// lmbake — offline lightmap baker for the ED VR simulator.
//
// Reads the static room exported by tools/bake/export.html (scene.bin), unwraps every
// lightmapped mesh into one UV atlas with xatlas, then path-traces diffuse irradiance for
// each atlas texel: area-light (LED panel) and disc-spot (examination light) sampling with
// soft shadows, plus multi-bounce indirect light using each material's average albedo.
// Irradiance is kept per light group so brightness can be tuned without re-baking.
//
// Build:  g++ -O3 -std=c++17 -pthread lmbake.cpp third_party/xatlas/xatlas.cpp -o lmbake
// Usage:  lmbake scene.bin outdir [--size 2048] [--spp 256] [--bounces 4] [--threads N]
//
// Outputs (outdir): meta.txt, g0.f32 g1.f32 g2.f32 (RGB irradiance per group),
// spot.f32 (direct irradiance from the spot, scalar), valid.u8 (0 empty, 1 ok, 2 inside),
// pos.f32, nrm.f32 (texel guides for denoising), size.f32 (texel size in metres), uv.bin.
#include "third_party/xatlas/xatlas.h"
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <unordered_map>
#include <string>
#include <thread>
#include <vector>

struct V { float x = 0, y = 0, z = 0; };
static inline V v3(float x, float y, float z) { return V{x, y, z}; }
static inline V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static inline V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static inline V operator-(V a) { return {-a.x, -a.y, -a.z}; }
static inline V operator*(V a, float s) { return {a.x * s, a.y * s, a.z * s}; }
static inline V mul(V a, V b) { return {a.x * b.x, a.y * b.y, a.z * b.z}; }
static inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static inline float len(V a) { return std::sqrt(dot(a, a)); }
static inline V norm(V a) { float l = len(a); return l > 1e-20f ? a * (1.f / l) : v3(0, 1, 0); }
static inline float vmax(V a) { return std::max(a.x, std::max(a.y, a.z)); }
static inline float comp(V a, int i) { return i == 0 ? a.x : i == 1 ? a.y : a.z; }

struct Rng {
  uint64_t s;
  explicit Rng(uint64_t seed) : s(seed * 0x9E3779B97F4A7C15ull + 1) {}
  inline uint32_t next() { s ^= s >> 12; s ^= s << 25; s ^= s >> 27; return uint32_t((s * 0x2545F4914F6CDD1Dull) >> 32); }
  inline float f() { return (next() >> 8) * (1.0f / 16777216.0f); }
};

struct Material { V albedo; float opacity; uint32_t flags; };
struct Light { uint32_t type, group; float f[20]; };
struct Mesh { uint32_t vc, ic, mat, flags; std::vector<V> pos, nrm; std::vector<uint32_t> idx, tobj; };

// ------------------------------------------------------------------ BVH
struct Tri { V v0, e1, e2, ng; uint32_t mesh, prim; };
struct Node { float bmin[3], bmax[3]; uint32_t start, count, right; };  // count>0: leaf

struct BVH {
  std::vector<Tri> tris;
  std::vector<Node> nodes;
  std::vector<uint32_t> order;
  struct Prim { float bmin[3], bmax[3], c[3]; };
  std::vector<Prim> prims;

  void build() {
    prims.resize(tris.size()); order.resize(tris.size());
    for (size_t i = 0; i < tris.size(); i++) {
      const Tri &t = tris[i]; V a = t.v0, b = t.v0 + t.e1, c = t.v0 + t.e2;
      for (int k = 0; k < 3; k++) {
        prims[i].bmin[k] = std::min(comp(a, k), std::min(comp(b, k), comp(c, k)));
        prims[i].bmax[k] = std::max(comp(a, k), std::max(comp(b, k), comp(c, k)));
        prims[i].c[k] = 0.5f * (prims[i].bmin[k] + prims[i].bmax[k]);
      }
      order[i] = uint32_t(i);
    }
    nodes.reserve(tris.size() * 2);
    nodes.push_back(Node{});
    split(0, 0, uint32_t(tris.size()));
    std::vector<Tri> sorted(tris.size());
    for (size_t i = 0; i < order.size(); i++) sorted[i] = tris[order[i]];
    tris.swap(sorted);
  }
  void bounds(uint32_t s, uint32_t n, float *bmin, float *bmax, float *cmin, float *cmax) {
    for (int k = 0; k < 3; k++) { bmin[k] = cmin[k] = 1e30f; bmax[k] = cmax[k] = -1e30f; }
    for (uint32_t i = s; i < s + n; i++) {
      const Prim &p = prims[order[i]];
      for (int k = 0; k < 3; k++) {
        bmin[k] = std::min(bmin[k], p.bmin[k]); bmax[k] = std::max(bmax[k], p.bmax[k]);
        cmin[k] = std::min(cmin[k], p.c[k]); cmax[k] = std::max(cmax[k], p.c[k]);
      }
    }
  }
  static float area(const float *a, const float *b) {
    float dx = std::max(0.f, b[0] - a[0]), dy = std::max(0.f, b[1] - a[1]), dz = std::max(0.f, b[2] - a[2]);
    return dx * dy + dy * dz + dz * dx;
  }
  void split(uint32_t ni, uint32_t s, uint32_t n) {
    float bmin[3], bmax[3], cmin[3], cmax[3];
    bounds(s, n, bmin, bmax, cmin, cmax);
    Node &node = nodes[ni];
    for (int k = 0; k < 3; k++) { node.bmin[k] = bmin[k]; node.bmax[k] = bmax[k]; }
    node.start = s; node.count = n; node.right = 0;
    if (n <= 4) return;
    const int B = 16;
    float bestCost = 1e30f; int bestAxis = -1, bestSplit = 0;
    for (int ax = 0; ax < 3; ax++) {
      float ext = cmax[ax] - cmin[ax];
      if (ext < 1e-9f) continue;
      struct Bin { float bmin[3], bmax[3]; uint32_t n; } bins[B];
      for (auto &b : bins) { for (int k = 0; k < 3; k++) { b.bmin[k] = 1e30f; b.bmax[k] = -1e30f; } b.n = 0; }
      for (uint32_t i = s; i < s + n; i++) {
        const Prim &p = prims[order[i]];
        int bi = std::min(B - 1, int((p.c[ax] - cmin[ax]) / ext * B));
        Bin &b = bins[bi]; b.n++;
        for (int k = 0; k < 3; k++) { b.bmin[k] = std::min(b.bmin[k], p.bmin[k]); b.bmax[k] = std::max(b.bmax[k], p.bmax[k]); }
      }
      float lA[B], rA[B]; uint32_t lN[B], rN[B];
      float mn[3] = {1e30f, 1e30f, 1e30f}, mx[3] = {-1e30f, -1e30f, -1e30f}; uint32_t cnt = 0;
      for (int i = 0; i < B; i++) {
        for (int k = 0; k < 3; k++) { mn[k] = std::min(mn[k], bins[i].bmin[k]); mx[k] = std::max(mx[k], bins[i].bmax[k]); }
        cnt += bins[i].n; lN[i] = cnt; lA[i] = cnt ? area(mn, mx) : 0;
      }
      for (int k = 0; k < 3; k++) { mn[k] = 1e30f; mx[k] = -1e30f; } cnt = 0;
      for (int i = B - 1; i >= 0; i--) {
        for (int k = 0; k < 3; k++) { mn[k] = std::min(mn[k], bins[i].bmin[k]); mx[k] = std::max(mx[k], bins[i].bmax[k]); }
        cnt += bins[i].n; rN[i] = cnt; rA[i] = cnt ? area(mn, mx) : 0;
      }
      for (int i = 0; i < B - 1; i++) {
        if (!lN[i] || !rN[i + 1]) continue;
        float c = lA[i] * lN[i] + rA[i + 1] * rN[i + 1];
        if (c < bestCost) { bestCost = c; bestAxis = ax; bestSplit = i; }
      }
    }
    float leafCost = area(bmin, bmax) * n;
    if (bestAxis < 0 || (bestCost >= leafCost && n <= 12)) return;
    float ext = cmax[bestAxis] - cmin[bestAxis];
    auto mid = std::partition(order.begin() + s, order.begin() + s + n, [&](uint32_t id) {
      int bi = std::min(B - 1, int((prims[id].c[bestAxis] - cmin[bestAxis]) / ext * B));
      return bi <= bestSplit;
    });
    uint32_t nl = uint32_t(mid - (order.begin() + s));
    if (nl == 0 || nl == n) nl = n / 2;
    uint32_t li = uint32_t(nodes.size()); nodes.push_back(Node{});
    uint32_t ri = uint32_t(nodes.size()); nodes.push_back(Node{});
    nodes[ni].count = 0; nodes[ni].start = li; nodes[ni].right = ri;
    split(li, s, nl);
    split(ri, s + nl, n - nl);
  }
  static inline bool slab(const Node &nd, const V &o, const V &inv, float tmax, float &tn) {
    float t0 = (nd.bmin[0] - o.x) * inv.x, t1 = (nd.bmax[0] - o.x) * inv.x;
    float tmin = std::min(t0, t1), tm = std::max(t0, t1);
    t0 = (nd.bmin[1] - o.y) * inv.y; t1 = (nd.bmax[1] - o.y) * inv.y;
    tmin = std::max(tmin, std::min(t0, t1)); tm = std::min(tm, std::max(t0, t1));
    t0 = (nd.bmin[2] - o.z) * inv.z; t1 = (nd.bmax[2] - o.z) * inv.z;
    tmin = std::max(tmin, std::min(t0, t1)); tm = std::min(tm, std::max(t0, t1));
    tn = tmin;
    return tm >= std::max(tmin, 0.f) && tmin < tmax;
  }
  static inline bool hitTri(const Tri &t, const V &o, const V &d, float tmin, float tmax, float &th, float &u, float &v) {
    V p = cross(d, t.e2); float det = dot(t.e1, p);
    if (std::fabs(det) < 1e-14f) return false;
    float id = 1.f / det; V s = o - t.v0;
    u = dot(s, p) * id; if (u < 0.f || u > 1.f) return false;
    V q = cross(s, t.e1); v = dot(d, q) * id; if (v < 0.f || u + v > 1.f) return false;
    th = dot(t.e2, q) * id;
    return th > tmin && th < tmax;
  }
  struct Hit { float t, u, v; uint32_t tri; };
  bool closest(const V &o, const V &d, float tmin, float tmax, Hit &h) const {
    V inv = v3(1.f / (std::fabs(d.x) > 1e-12f ? d.x : 1e-12f), 1.f / (std::fabs(d.y) > 1e-12f ? d.y : 1e-12f), 1.f / (std::fabs(d.z) > 1e-12f ? d.z : 1e-12f));
    uint32_t stack[64]; int sp = 0; stack[sp++] = 0; bool any = false; h.t = tmax;
    while (sp) {
      const Node &nd = nodes[stack[--sp]]; float tn;
      if (!slab(nd, o, inv, h.t, tn)) continue;
      if (nd.count) {
        for (uint32_t i = nd.start; i < nd.start + nd.count; i++) {
          float th, u, v;
          if (hitTri(tris[i], o, d, tmin, h.t, th, u, v)) { h.t = th; h.u = u; h.v = v; h.tri = i; any = true; }
        }
      } else {
        float ta, tb; const Node &a = nodes[nd.start], &b = nodes[nd.right];
        bool ha = slab(a, o, inv, h.t, ta), hb = slab(b, o, inv, h.t, tb);
        if (ha && hb) { if (ta < tb) { stack[sp++] = nd.right; stack[sp++] = nd.start; } else { stack[sp++] = nd.start; stack[sp++] = nd.right; } }
        else if (ha) stack[sp++] = nd.start; else if (hb) stack[sp++] = nd.right;
      }
    }
    return any;
  }
  // Shadow ray with stochastic transparency (curtain mesh band).
  bool occluded(const V &o, const V &d, float tmin, float tmax, const std::vector<Mesh> &meshes, const std::vector<Material> &mats, Rng &rng) const {
    V inv = v3(1.f / (std::fabs(d.x) > 1e-12f ? d.x : 1e-12f), 1.f / (std::fabs(d.y) > 1e-12f ? d.y : 1e-12f), 1.f / (std::fabs(d.z) > 1e-12f ? d.z : 1e-12f));
    uint32_t stack[64]; int sp = 0; stack[sp++] = 0;
    while (sp) {
      const Node &nd = nodes[stack[--sp]]; float tn;
      if (!slab(nd, o, inv, tmax, tn)) continue;
      if (nd.count) {
        for (uint32_t i = nd.start; i < nd.start + nd.count; i++) {
          float th, u, v;
          if (hitTri(tris[i], o, d, tmin, tmax, th, u, v)) {
            float op = mats[meshes[tris[i].mesh].mat].opacity;
            if (op >= 0.999f || rng.f() < op) return true;
          }
        }
      } else { stack[sp++] = nd.start; stack[sp++] = nd.right; }
    }
    return false;
  }
};

// ------------------------------------------------------------------ scene
static std::vector<Material> mats;
static std::vector<Light> lights;
static std::vector<Mesh> meshes;
static BVH bvh;
static const int NG = 3;
static float groupW[NG] = {16.f, 12.f, 1.f};   // final radiance scale per group (for light selection only)

static bool readScene(const char *path) {
  FILE *f = fopen(path, "rb"); if (!f) return false;
  auto rd = [&](void *p, size_t n) { if (fread(p, 1, n, f) != n) { fprintf(stderr, "short read\n"); exit(1); } };
  char magic[4]; rd(magic, 4);
  if (memcmp(magic, "LMB1", 4)) { fprintf(stderr, "bad magic\n"); return false; }
  uint32_t n; rd(&n, 4); mats.resize(n);
  for (auto &m : mats) { float a[3]; rd(a, 12); m.albedo = v3(a[0], a[1], a[2]); rd(&m.opacity, 4); rd(&m.flags, 4); }
  rd(&n, 4); lights.resize(n);
  for (auto &l : lights) { rd(&l.type, 4); rd(&l.group, 4); rd(l.f, 80); }
  rd(&n, 4); meshes.resize(n);
  for (auto &m : meshes) {
    rd(&m.vc, 4); rd(&m.ic, 4); rd(&m.mat, 4); rd(&m.flags, 4);
    m.pos.resize(m.vc); m.nrm.resize(m.vc); m.idx.resize(m.ic);
    m.tobj.resize(m.ic / 3);
    rd(m.pos.data(), 12 * m.vc); rd(m.nrm.data(), 12 * m.vc); rd(m.idx.data(), 4 * m.ic); rd(m.tobj.data(), 4 * (m.ic / 3));
  }
  fclose(f);
  return true;
}

static inline V lf3(const Light &l, int o) { return v3(l.f[o], l.f[o + 1], l.f[o + 2]); }

// Unshadowed irradiance estimate at x from light i (for light selection).
static float lightEstimate(const Light &l, const V &x, const V &n) {
  if (l.type == 0) {
    V c = lf3(l, 0), a = lf3(l, 3), b = lf3(l, 6), ln = lf3(l, 9), L = lf3(l, 12);
    V d = c - x; float d2 = std::max(dot(d, d), 1e-4f); V w = d * (1.f / std::sqrt(d2));
    float A = 4.f * len(cross(a, b));
    float r2 = dot(a, a) + dot(b, b);
    float cx = std::max(dot(n, w), 0.f) + 0.15f, cl = std::max(dot(ln, -w), 0.f) + 0.15f;
    return vmax(L) * A * cx * cl / (d2 + r2);
  } else {
    V p = lf3(l, 0), L = lf3(l, 6); V d = p - x; float d2 = std::max(dot(d, d), 1e-4f);
    V w = d * (1.f / std::sqrt(d2)); float cx = std::max(dot(n, w), 0.f) + 0.1f;
    float cosA = dot(-w, lf3(l, 3)); float cosO = l.f[10];
    if (cosA < cosO - 0.05f) return 0.f;
    return vmax(L) * cx / d2;
  }
}

static inline float smoothstep(float e0, float e1, float x) { float t = std::min(1.f, std::max(0.f, (x - e0) / (e1 - e0))); return t * t * (3.f - 2.f * t); }

// One next-event estimate of direct irradiance at x (normal n). Adds into Eg[group]; spot scalar into *spot.
static void directLight(const V &x, const V &n, Rng &rng, V *Eg, float *spot, float wgt, float su = -1.f, float sv = -1.f) {
  float est[16], tot = 0; int nl = int(lights.size());
  for (int i = 0; i < nl; i++) { est[i] = lightEstimate(lights[i], x, n) * groupW[lights[i].group]; tot += est[i]; }
  if (tot <= 0) return;
  float r = rng.f() * tot; int li = 0;
  for (; li < nl - 1; li++) { if (r < est[li]) break; r -= est[li]; }
  float pdf = est[li] / tot; if (pdf <= 0) return;
  const Light &l = lights[li];
  V y, w; float d2, dist; V contrib; float scalar = 0;
  if (l.type == 0) {
    V c = lf3(l, 0), a = lf3(l, 3), b = lf3(l, 6), ln = lf3(l, 9), L = lf3(l, 12);
    float ru = su >= 0 ? su : rng.f(), rv = sv >= 0 ? sv : rng.f();
    y = c + a * (2.f * ru - 1.f) + b * (2.f * rv - 1.f);
    V d = y - x; d2 = dot(d, d); dist = std::sqrt(d2); w = d * (1.f / dist);
    float cx = dot(n, w), cl = dot(ln, -w);
    if (cx <= 0 || cl <= 0) return;
    float A = 4.f * len(cross(a, b));
    contrib = L * (cx * cl * A / std::max(d2, 1e-6f));
  } else {
    V p = lf3(l, 0), dir = lf3(l, 3), I = lf3(l, 6);
    float rad = l.f[9], cosO = l.f[10], cosI = l.f[11], cut = l.f[12], decay = l.f[13];
    // uniform point on the emitting disc (perpendicular to the spot axis)
    V t1 = norm(std::fabs(dir.y) < 0.9f ? cross(dir, v3(0, 1, 0)) : cross(dir, v3(1, 0, 0))), t2 = cross(dir, t1);
    float rr = rad * std::sqrt(su >= 0 ? su : rng.f()), ph = 6.2831853f * (sv >= 0 ? sv : rng.f());
    y = p + t1 * (rr * std::cos(ph)) + t2 * (rr * std::sin(ph));
    V d = y - x; d2 = dot(d, d); dist = std::sqrt(d2); w = d * (1.f / dist);
    float cx = dot(n, w); if (cx <= 0) return;
    float att = smoothstep(cosO, cosI, dot(-w, dir)); if (att <= 0) return;
    float fall = 1.f / std::max(std::pow(dist, decay), 0.01f);
    if (cut > 0) { float q = dist / cut; q = q * q * q * q; float s = std::max(0.f, 1.f - q); fall *= s * s; }
    contrib = I * (att * fall * cx);
    scalar = l.f[14] * att * fall * cx;
  }
  if (bvh.occluded(x, w, 1e-4f, dist - 1e-3f, meshes, mats, rng)) return;
  Eg[l.group] = Eg[l.group] + contrib * (wgt / pdf);
  if (l.type == 1 && spot) *spot += scalar * wgt / pdf;
}

static inline V cosineSample(const V &n, Rng &rng, float u1 = -1.f, float u2 = -1.f) {
  float r1 = u1 >= 0 ? u1 : rng.f(), r2 = u2 >= 0 ? u2 : rng.f(); float r = std::sqrt(r1), ph = 6.2831853f * r2;
  V t = norm(std::fabs(n.x) > 0.5f ? cross(n, v3(0, 1, 0)) : cross(n, v3(1, 0, 0))), b = cross(n, t);
  return norm(t * (r * std::cos(ph)) + b * (r * std::sin(ph)) + n * std::sqrt(std::max(0.f, 1.f - r1)));
}

// ------------------------------------------------------------------ main
int main(int argc, char **argv) {
  if (argc < 3) { fprintf(stderr, "usage: lmbake scene.bin outdir [--size 2048] [--spp 256] [--bounces 4] [--threads N] [--padding 3]\n"); return 1; }
  std::string out = argv[2];
  int maxSize = 2048, spp = 256, bounces = 4, threads = int(std::thread::hardware_concurrency()), padding = 3;
  float farScale = 0.25f;
  for (int i = 3; i + 1 < argc; i += 2) {
    std::string k = argv[i];
    if (k == "--size") maxSize = atoi(argv[i + 1]);
    else if (k == "--spp") spp = atoi(argv[i + 1]);
    else if (k == "--bounces") bounces = atoi(argv[i + 1]);
    else if (k == "--threads") threads = atoi(argv[i + 1]);
    else if (k == "--padding") padding = atoi(argv[i + 1]);
    else if (k == "--far") farScale = float(atof(argv[i + 1]));
    else if (k == "--weights") sscanf(argv[i + 1], "%f,%f,%f", &groupW[0], &groupW[1], &groupW[2]);
  }
  if (threads < 1) threads = 1;
  auto T0 = std::chrono::steady_clock::now();
  auto secs = [&]() { return std::chrono::duration<double>(std::chrono::steady_clock::now() - T0).count(); };
  if (!readScene(argv[1])) { fprintf(stderr, "cannot read %s\n", argv[1]); return 1; }
  size_t ntri = 0; for (auto &m : meshes) ntri += m.ic / 3;
  printf("scene: %zu materials, %zu lights, %zu meshes, %zu triangles\n", mats.size(), lights.size(), meshes.size(), ntri);

  // BVH over everything (lightmapped + occluder-only meshes)
  bvh.tris.reserve(ntri);
  for (uint32_t mi = 0; mi < meshes.size(); mi++) {
    const Mesh &m = meshes[mi];
    for (uint32_t t = 0; t < m.ic / 3; t++) {
      V a = m.pos[m.idx[3 * t]], b = m.pos[m.idx[3 * t + 1]], c = m.pos[m.idx[3 * t + 2]];
      Tri tr; tr.v0 = a; tr.e1 = b - a; tr.e2 = c - a; tr.ng = norm(cross(tr.e1, tr.e2)); tr.mesh = mi; tr.prim = t;
      if (len(cross(tr.e1, tr.e2)) < 1e-12f) continue;
      bvh.tris.push_back(tr);
    }
  }
  bvh.build();
  printf("bvh: %zu nodes (%.1fs)\n", bvh.nodes.size(), secs());

  // ---------------------------------------------------------------- atlas
  std::vector<uint32_t> atlasMeshes;
  for (uint32_t i = 0; i < meshes.size(); i++) if (meshes[i].flags & 1) atlasMeshes.push_back(i);
  // Texel density per connected piece: full where the learner can see it from inside the
  // bay, reduced for distant surfaces and for faces that cannot be seen from the bay at all.
  // (Pieces are scaled about their own centre in the copy given to xatlas only.)
  const V views[] = {v3(-0.95f, 1.6f, 0.5f), v3(0.f, 1.6f, 0.7f), v3(0.9f, 1.6f, 0.9f), v3(-0.6f, 1.6f, -0.8f), v3(0.9f, 1.6f, -1.f), v3(0.f, 1.6f, 1.9f), v3(-1.2f, 1.1f, 1.2f)};
  std::vector<std::vector<V>> xpos(atlasMeshes.size());
  double surf = 0; size_t ncomp = 0, nfar = 0, nhid = 0;
  {
    Rng vr(99);
    for (uint32_t ai = 0; ai < atlasMeshes.size(); ai++) {
      const Mesh &m = meshes[atlasMeshes[ai]];
      // one piece per source object (before static batching)
      std::vector<std::vector<uint32_t>> comps; std::unordered_map<uint32_t, int> cid;
      for (uint32_t t = 0; t < m.ic / 3; t++) {
        auto it = cid.find(m.tobj[t]);
        if (it == cid.end()) { it = cid.emplace(m.tobj[t], int(comps.size())).first; comps.emplace_back(); }
        comps[it->second].push_back(t);
      }
      xpos[ai] = m.pos;
      bool two = (mats[m.mat].flags & 1) != 0;
      for (auto &cp : comps) {
        V c{}; double A = 0;
        for (uint32_t t : cp) { V a = m.pos[m.idx[3 * t]], b = m.pos[m.idx[3 * t + 1]], d = m.pos[m.idx[3 * t + 2]]; float ar = 0.5f * len(cross(b - a, d - a)); c = c + (a + b + d) * (ar / 3.f); A += ar; }
        if (A <= 0) continue;
        c = c * float(1.0 / A);
        // visibility from the bay viewpoints at a few points of the piece
        bool vis = false; float dmin = 1e9f;
        for (int k = 0; k < 24 && !vis; k++) {
          uint32_t t = cp[vr.next() % cp.size()];
          V a = m.pos[m.idx[3 * t]], b = m.pos[m.idx[3 * t + 1]], d = m.pos[m.idx[3 * t + 2]];
          float r1 = vr.f(), r2 = vr.f(); if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; }
          V q = a + (b - a) * r1 + (d - a) * r2, n = norm(cross(b - a, d - a));
          V na = m.nrm[m.idx[3 * t]]; if (dot(n, na) < 0) n = -n;
          for (const V &vp : views) {
            V w = vp - q; float dist = len(w); w = w * (1.f / dist);
            dmin = std::min(dmin, len(q - views[1]));
            if (!two && dot(w, n) <= 0) continue;
            V o = q + (dot(w, n) > 0 ? n : -n) * 1e-3f;
            if (!bvh.occluded(o, w, 1e-4f, dist - 1e-3f, meshes, mats, vr)) { vis = true; break; }
          }
        }
        float k = !vis ? 0.3f : (len(c - views[1]) < 3.6f ? 1.f : 0.6f);
        ncomp++; if (!vis) nhid++; else if (k < 1) nfar++;
        std::vector<char> done(m.vc, 0);
        for (uint32_t t : cp) for (int j = 0; j < 3; j++) { uint32_t vi = m.idx[3 * t + j]; if (!done[vi]) { done[vi] = 1; xpos[ai][vi] = c + (m.pos[vi] - c) * k; } }
        surf += A * k * k;
      }
    }
    printf("density: %zu pieces, %zu distant (x0.6), %zu hidden (x0.3) (%.1fs)\n", ncomp, nfar, nhid, secs());
  }
  xatlas::Atlas *atlas = xatlas::Create();
  for (uint32_t ai = 0; ai < atlasMeshes.size(); ai++) {
    const Mesh &m = meshes[atlasMeshes[ai]];
    xatlas::MeshDecl d;
    d.vertexCount = m.vc; d.vertexPositionData = xpos[ai].data(); d.vertexPositionStride = 12;
    d.vertexNormalData = m.nrm.data(); d.vertexNormalStride = 12;
    d.indexCount = m.ic; d.indexData = m.idx.data(); d.indexFormat = xatlas::IndexFormat::UInt32;
    d.epsilon = 1e-5f;
    xatlas::AddMeshError e = xatlas::AddMesh(atlas, d, uint32_t(atlasMeshes.size()));
    if (e != xatlas::AddMeshError::Success) { fprintf(stderr, "xatlas AddMesh %u: %s\n", ai, xatlas::StringForEnum(e)); return 1; }
  }
  xatlas::ChartOptions co;
  xatlas::ComputeCharts(atlas, co);

  xatlas::PackOptions po; po.padding = padding; po.bilinear = true; po.resolution = 0;
  // pick texels-per-metre so the single atlas fits in maxSize
  float tpu = float(std::sqrt(double(maxSize) * maxSize * 0.62 / surf));
  for (int iter = 0; iter < 8; iter++) {
    po.texelsPerUnit = tpu;
    xatlas::PackCharts(atlas, po);
    printf("pack: %.1f texels/m -> %ux%u, %u atlas(es), %u charts, util %.0f%%\n", tpu, atlas->width, atlas->height, atlas->atlasCount, atlas->chartCount, atlas->utilization ? atlas->utilization[0] * 100 : 0.f);
    if (atlas->atlasCount == 1 && atlas->width <= uint32_t(maxSize) && atlas->height <= uint32_t(maxSize)) break;
    tpu *= 0.94f * std::min(1.f, float(maxSize) / float(std::max(atlas->width, atlas->height)));
  }
  const int W = int(atlas->width), H = int(atlas->height);
  printf("weighted surface %.1f m2, %.1f texels/m in the bay (%.1f mm/texel)\n", surf, tpu, 1000.f / tpu);

  // ---------------------------------------------------------------- rasterise texels
  struct Texel { V p, n, ng; float size; uint32_t mesh; float dist; };
  std::vector<Texel> tex(size_t(W) * H);
  for (auto &t : tex) { t.dist = 1e9f; t.mesh = 0xffffffff; }
  for (uint32_t ai = 0; ai < atlasMeshes.size(); ai++) {
    const xatlas::Mesh &om = atlas->meshes[ai];
    const Mesh &m = meshes[atlasMeshes[ai]];
    for (uint32_t t = 0; t < om.indexCount / 3; t++) {
      const xatlas::Vertex *vv[3] = {&om.vertexArray[om.indexArray[3 * t]], &om.vertexArray[om.indexArray[3 * t + 1]], &om.vertexArray[om.indexArray[3 * t + 2]]};
      if (vv[0]->atlasIndex < 0) continue;
      float ux[3], uy[3]; V P[3], N[3];
      for (int k = 0; k < 3; k++) { ux[k] = vv[k]->uv[0]; uy[k] = vv[k]->uv[1]; P[k] = m.pos[vv[k]->xref]; N[k] = m.nrm[vv[k]->xref]; }
      V ng = cross(P[1] - P[0], P[2] - P[0]); float wa = 0.5f * len(ng); ng = norm(ng);
      float ua = 0.5f * std::fabs((ux[1] - ux[0]) * (uy[2] - uy[0]) - (ux[2] - ux[0]) * (uy[1] - uy[0]));
      if (ua < 1e-9f || wa < 1e-14f) continue;
      V nsum = N[0] + N[1] + N[2]; if (dot(ng, nsum) < 0) ng = -ng;
      float tsize = std::sqrt(wa / ua);
      int x0 = std::max(0, int(std::floor(std::min({ux[0], ux[1], ux[2]}) - 1))), x1 = std::min(W - 1, int(std::ceil(std::max({ux[0], ux[1], ux[2]}) + 1)));
      int y0 = std::max(0, int(std::floor(std::min({uy[0], uy[1], uy[2]}) - 1))), y1 = std::min(H - 1, int(std::ceil(std::max({uy[0], uy[1], uy[2]}) + 1)));
      float den = (uy[1] - uy[2]) * (ux[0] - ux[2]) + (ux[2] - ux[1]) * (uy[0] - uy[2]);
      for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) {
        float px = x + 0.5f, py = y + 0.5f;
        float b0 = ((uy[1] - uy[2]) * (px - ux[2]) + (ux[2] - ux[1]) * (py - uy[2])) / den;
        float b1 = ((uy[2] - uy[0]) * (px - ux[2]) + (ux[0] - ux[2]) * (py - uy[2])) / den;
        float b2 = 1.f - b0 - b1;
        float dist = 0;
        if (b0 < 0 || b1 < 0 || b2 < 0) {
          // closest point on the triangle (in texel space) for conservative coverage
          float cb0 = std::max(0.f, b0), cb1 = std::max(0.f, b1), cb2 = std::max(0.f, b2); float s = cb0 + cb1 + cb2; cb0 /= s; cb1 /= s; cb2 /= s;
          float qx = cb0 * ux[0] + cb1 * ux[1] + cb2 * ux[2], qy = cb0 * uy[0] + cb1 * uy[1] + cb2 * uy[2];
          dist = std::hypot(qx - px, qy - py);
          if (dist > 0.75f) continue;
          b0 = cb0; b1 = cb1; b2 = cb2; dist += 0.01f;
        }
        Texel &T = tex[size_t(y) * W + x];
        if (dist >= T.dist) continue;
        T.dist = dist; T.mesh = atlasMeshes[ai];
        T.p = P[0] * b0 + P[1] * b1 + P[2] * b2;
        T.n = norm(N[0] * b0 + N[1] * b1 + N[2] * b2);
        T.ng = ng; T.size = tsize;
      }
    }
  }
  size_t used = 0; for (auto &t : tex) if (t.mesh != 0xffffffff) used++;
  printf("texels: %zu of %d (%.0f%%) (%.1fs)\n", used, W * H, 100.0 * used / (W * H), secs());

  // ---------------------------------------------------------------- path trace
  std::vector<float> G(size_t(W) * H * 3 * NG, 0.f), SP(size_t(W) * H, 0.f);
  std::vector<uint8_t> valid(size_t(W) * H, 0);
  std::atomic<int> nextRow{0}, rowsDone{0};
  V focus = v3(0, 1.2f, 0);
  auto worker = [&](int tid) {
    Rng rng(1234567 + tid * 7919);
    for (;;) {
      int y = nextRow++; if (y >= H) break;
      for (int x = 0; x < W; x++) {
        size_t ti = size_t(y) * W + x; Texel &T = tex[ti];
        if (T.mesh == 0xffffffff) continue;
        const Material &mt = mats[meshes[T.mesh].mat];
        bool two = (mt.flags & 1) != 0;
        float dfocus = len(T.p - focus);
        int n = dfocus < 3.2f ? spp : std::max(16, int(spp * (dfocus < 5.5f ? 0.5f : farScale)));
        V Eg[NG]; float Es = 0; int inside = 0, primary = 0;
        int strat = std::max(1, int(std::sqrt(float(n) / (two ? 2.f : 1.f))));
        float rot[4] = {rng.f(), rng.f(), rng.f(), rng.f()};   // Cranley-Patterson rotation per texel
        V tA = norm(std::fabs(T.ng.x) > 0.5f ? cross(T.ng, v3(0, 1, 0)) : cross(T.ng, v3(1, 0, 0))), tB = cross(T.ng, tA);
        for (int s = 0; s < n; s++) {
          bool back = two && (s & 1);
          V ng = back ? -T.ng : T.ng, ns = back ? -T.n : T.n;
          // jitter inside the texel footprint
          V p = T.p + tA * ((rng.f() - 0.5f) * T.size) + tB * ((rng.f() - 0.5f) * T.size);
          V o = p + ng * (1.5e-4f + 0.02f * T.size);
          float w = 1.f / n;
          int si = (two ? s / 2 : s) % (strat * strat);
          auto st = [&](int axis, int cell, float r) { float u = (cell + rng.f()) / strat + r; return u - std::floor(u); };
          float l1 = st(0, si % strat, rot[0]), l2 = st(1, si / strat, rot[1]);
          float d1 = st(0, (si * 7 + 3) % strat, rot[2]), d2 = st(1, ((si * 7 + 3) / strat) % strat, rot[3]);
          directLight(o, ns, rng, Eg, &Es, w, l1, l2);
          // indirect: cosine-weighted path, E_ind = sum_k (prod albedo) * E_direct(q_k)
          V thr = v3(1, 1, 1), org = o, nn = ns;
          for (int b = 0; b < bounces; b++) {
            V d = b == 0 ? cosineSample(nn, rng, d1, d2) : cosineSample(nn, rng);
            if (dot(d, ng) <= 0 && b == 0) d = d - ng * (2.f * dot(d, ng));
            BVH::Hit h;
            if (!bvh.closest(org, d, 1e-4f, 1e30f, h)) break;
            const Tri &tr = bvh.tris[h.tri];
            const Material &hm = mats[meshes[tr.mesh].mat];
            bool hTwo = (hm.flags & 1) != 0;
            V hn = tr.ng;
            if (dot(hn, d) > 0) {
              if (!hTwo) { if (b == 0) inside++; break; }
              hn = -hn;
            }
            if (b == 0) primary++;
            V q = org + d * h.t;
            thr = mul(thr, hm.albedo);
            V Ed[NG];
            directLight(q + hn * 2e-4f, hn, rng, Ed, nullptr, 1.f);
            for (int g = 0; g < NG; g++) Eg[g] = Eg[g] + mul(thr, Ed[g]) * w;
            if (b >= 1) { float pc = std::min(0.95f, vmax(thr)); if (rng.f() > pc) break; thr = thr * (1.f / pc); }
            org = q + hn * 2e-4f; nn = hn;
          }
        }
        float* g = &G[ti * 3 * NG];
        for (int k = 0; k < NG; k++) { g[3 * k] = Eg[k].x; g[3 * k + 1] = Eg[k].y; g[3 * k + 2] = Eg[k].z; }
        SP[ti] = Es;
        valid[ti] = (inside > 0.3f * (inside + primary + 1)) ? 2 : 1;
      }
      int d = ++rowsDone;
      if (tid == 0 && (d % 64 == 0)) { printf("  rows %d/%d  %.0fs\n", d, H, secs()); fflush(stdout); }
    }
  };
  std::vector<std::thread> pool;
  for (int i = 0; i < threads; i++) pool.emplace_back(worker, i);
  for (auto &t : pool) t.join();
  printf("traced (%.1fs)\n", secs());

  // ---------------------------------------------------------------- write
  auto wr = [&](const std::string &name, const void *p, size_t n) { FILE *f = fopen((out + "/" + name).c_str(), "wb"); fwrite(p, 1, n, f); fclose(f); };
  for (int k = 0; k < NG; k++) {
    std::vector<float> one(size_t(W) * H * 3);
    for (size_t i = 0; i < size_t(W) * H; i++) for (int c = 0; c < 3; c++) one[i * 3 + c] = G[i * 3 * NG + 3 * k + c];
    wr("g" + std::to_string(k) + ".f32", one.data(), one.size() * 4);
  }
  wr("spot.f32", SP.data(), SP.size() * 4);
  wr("valid.u8", valid.data(), valid.size());
  std::vector<float> P(size_t(W) * H * 3, 0.f), N(size_t(W) * H * 3, 0.f), S(size_t(W) * H, 0.f);
  for (size_t i = 0; i < tex.size(); i++) if (tex[i].mesh != 0xffffffff) {
    P[i * 3] = tex[i].p.x; P[i * 3 + 1] = tex[i].p.y; P[i * 3 + 2] = tex[i].p.z;
    N[i * 3] = tex[i].n.x; N[i * 3 + 1] = tex[i].n.y; N[i * 3 + 2] = tex[i].n.z; S[i] = tex[i].size;
  }
  wr("pos.f32", P.data(), P.size() * 4); wr("nrm.f32", N.data(), N.size() * 4); wr("size.f32", S.data(), S.size() * 4);
  // uv.bin: per lightmapped mesh (export order): vc, ic, xref[vc], uv[2vc] (normalised), idx[ic]
  {
    FILE *f = fopen((out + "/uv.bin").c_str(), "wb");
    uint32_t n = uint32_t(atlasMeshes.size()); fwrite(&n, 4, 1, f);
    for (uint32_t ai = 0; ai < n; ai++) {
      const xatlas::Mesh &om = atlas->meshes[ai];
      fwrite(&om.vertexCount, 4, 1, f); fwrite(&om.indexCount, 4, 1, f);
      std::vector<uint32_t> xr(om.vertexCount); std::vector<float> uv(om.vertexCount * 2);
      for (uint32_t v = 0; v < om.vertexCount; v++) { xr[v] = om.vertexArray[v].xref; uv[2 * v] = om.vertexArray[v].uv[0] / W; uv[2 * v + 1] = om.vertexArray[v].uv[1] / H; }
      fwrite(xr.data(), 4, xr.size(), f); fwrite(uv.data(), 4, uv.size(), f); fwrite(om.indexArray, 4, om.indexCount, f);
    }
    fclose(f);
  }
  FILE *f = fopen((out + "/meta.txt").c_str(), "w");
  fprintf(f, "%d %d %d %f %d %d\n", W, H, NG, tpu, spp, bounces); fclose(f);
  xatlas::Destroy(atlas);
  printf("done %dx%d in %.1fs\n", W, H, secs());
  return 0;
}
