// WebAssembly SIMD128 compute kernels for ink/astral.js
// Self-contained freestanding C (no libc/libm imports). Built via ink/build-wasm.sh.

#include <stdint.h>
#include <wasm_simd128.h>

extern unsigned char __heap_base;

#define EXPORT __attribute__((visibility("default")))

EXPORT uint32_t get_heap_base(void) {
  return (uint32_t)(uintptr_t)&__heap_base;
}

// ---------- Exact IEEE-754 Math Helpers (no libm) ----------

static inline double k_fabs(double x) {
  return __builtin_fabs(x);
}

static inline double k_sqrt(double x) {
  return __builtin_sqrt(x);
}

static inline double k_ceil(double x) {
  return __builtin_ceil(x);
}

static inline double k_rint(double x) {
  return __builtin_rint(x);
}

static inline uint8_t clamp_u8(double x) {
  if (!(x > 0.0)) return 0;
  if (x >= 255.0) return 255;
  return (uint8_t)(int)k_rint(x);
}

// 128-entry LUT for zero-division, zero-branch double logarithm (~5e-14 accuracy).
static const double LOG_INV[128] = {
  1.0000000000000000, 0.98841698841698844, 0.98084291187739459, 0.97338403041825095,
  0.96603773584905661, 0.95880149812734083, 0.95167286245353155, 0.94464944649446492,
  0.93772893772893773, 0.93090909090909091, 0.92418772563176899, 0.91756272401433692,
  0.91103202846975084, 0.90459363957597172, 0.89824561403508774, 0.89198606271777003,
  0.88581314878892736, 0.87972508591065290, 0.87372013651877134, 0.86779661016949150,
  0.86195286195286192, 0.85618729096989965, 0.85049833887043191, 0.84488448844884489,
  0.83934426229508197, 0.83387622149837137, 0.82847896440129454, 0.82315112540192925,
  0.81789137380191690, 0.81269841269841270, 0.80757097791798105, 0.80250783699059558,
  0.79750778816199375, 0.79256965944272451, 0.78769230769230769, 0.78287461773700306,
  0.77811550151975684, 0.77341389728096677, 0.76876876876876876, 0.76417910447761195,
  0.75964391691394662, 0.75516224188790559, 0.75073313782991202, 0.74635568513119532,
  0.74202898550724639, 0.73775216138328525, 0.73352435530085958, 0.72934472934472938,
  0.72521246458923516, 0.72112676056338032, 0.71708683473389356, 0.71309192200557103,
  0.70914127423822715, 0.70523415977961434, 0.70136986301369864, 0.69754768392370570,
  0.69376693766937669, 0.69002695417789761, 0.68632707774798929, 0.68266666666666664,
  0.67904509283819625, 0.67546174142480209, 0.67191601049868765, 0.66840731070496084,
  0.66493506493506493, 0.66149870801033595, 0.65809768637532129, 0.65473145780051156,
  0.65139949109414763, 0.64810126582278482, 0.64483627204030225, 0.64160401002506262,
  0.63840399002493764, 0.63523573200992556, 0.63209876543209875, 0.62899262899262898,
  0.62591687041564792, 0.62287104622871048, 0.61985472154963683, 0.61686746987951813,
  0.61390887290167862, 0.61097852028639621, 0.60807600950118768, 0.60520094562647753,
  0.60235294117647054, 0.59953161592505855, 0.59673659673659674, 0.59396751740139209,
  0.59122401847575057, 0.58850574712643677, 0.58581235697940504, 0.58314350797266512,
  0.58049886621315194, 0.57787810383747173, 0.57528089887640455, 0.57270693512304249,
  0.57015590200445432, 0.56762749445676275, 0.56512141280353201, 0.56263736263736264,
  0.56017505470459517, 0.55773420479302838, 0.55531453362255967, 0.55291576673866094,
  0.55053763440860215, 0.54817987152034264, 0.54584221748400852, 0.54352441613588109,
  0.54122621564482032, 0.53894736842105262, 0.53668763102725370, 0.53444676409185798,
  0.53222453222453225, 0.53002070393374745, 0.52783505154639176, 0.52566735112936347,
  0.52351738241308798, 0.52138492871690423, 0.51926977687626774, 0.51717171717171717,
  0.51509054325955739, 0.51302605210420837, 0.51097804391217561, 0.50894632206759438,
  0.50693069306930694, 0.50493096646942803, 0.50294695481335949, 0.50097847358121328
};

static const double LOG_C[128] = {
  0.0000000000000000, 0.011650617219975274, 0.019342962843130935, 0.026976587698202076,
  0.034552381506659735, 0.042071213920687058, 0.049533935122276634, 0.056941376400138424,
  0.064294350705397255, 0.071593653187008818, 0.078840061707776021, 0.086034337341803158,
  0.093177224854183296, 0.10026945316367515, 0.10731173578908805, 0.11430477128005863,
  0.12124924363286968, 0.12814582269193003, 0.13499516453750482, 0.14179791186025736,
  0.14855469432313714, 0.15526612891112396, 0.16193282026931324, 0.16855536102980667,
  0.17513433212784915, 0.18167030310763468, 0.18816383241818299, 0.19461546769967167,
  0.20102574606059073, 0.20739519434607059, 0.21372432939771813, 0.22001365830528211,
  0.22626367865045338, 0.23247487874309405, 0.23864773785017501, 0.24478272641769092,
  0.25088030628580943, 0.25694093089750042, 0.26296504550088134, 0.26895308734550394,
  0.27490548587279928, 0.28082266290088775, 0.28670503280395432, 0.29255300268637746,
  0.29836697255179728, 0.30414733546729672, 0.30989447772286471, 0.31560877898630335,
  0.32129061245373430, 0.32694034499585334, 0.33255833730007661, 0.33814494400871642,
  0.34370051385331846, 0.34922538978528828, 0.35471990910292900, 0.36018440357500781,
  0.36561919956096472, 0.37102461812787269, 0.37640097516425308, 0.38174858149084834,
  0.38706774296844826, 0.39235876060286390, 0.39762193064713847, 0.40285754470108354,
  0.40806588980822173, 0.41324724855021933, 0.41840189913888381, 0.42353011550580327,
  0.42863216738969878, 0.43370832042155938, 0.43875883620762796, 0.44378397241030099,
  0.44878398282700671, 0.45375911746712050, 0.45870962262697668, 0.46363574096303251,
  0.46853771156323926, 0.47341577001667212, 0.47827014848147031, 0.48310107575113581,
  0.48790877731923898, 0.49269347544257525, 0.49745538920281895, 0.50219473456671548,
  0.50691172444485433, 0.51160656874906207, 0.51627947444845446, 0.52093064562418534,
  0.52556028352292739, 0.53016858660912158, 0.53475575061602765, 0.53932196859560888,
  0.54386743096728352, 0.54839232556557316, 0.55289683768667774, 0.55738115013400635,
  0.56184544326269181, 0.56628989502311589, 0.57071468100347156, 0.57511997447138796,
  0.57950594641464226, 0.58387276558098267, 0.58822059851708608, 0.59254960960667158,
  0.59685996110779382, 0.60115181318933486, 0.60542532396671689, 0.60968064953685530,
  0.61391794401237054, 0.61813735955507876, 0.62233904640877880, 0.62652315293135274,
  0.63068982562619869, 0.63483920917301018, 0.63897144645792070, 0.64308667860302737,
  0.64718504499530960, 0.65126668331495807, 0.65533172956312757, 0.65938031808912778,
  0.66341258161706629, 0.66742865127195616, 0.67142865660530238, 0.67541272562017673,
  0.67938098479579734, 0.68333355911162064, 0.68727057207096032, 0.69119214572414200
};

// Natural logarithm for positive finite x; zero divisions, zero branches.
static inline double k_log(double x) {
  union { double d; uint64_t u; } v = { x };
  int64_t e = (int64_t)((v.u >> 52) & 0x7ffu) - 1023;
  uint32_t idx = (uint32_t)((v.u >> 45) & 127u);
  v.u = (v.u & 0x000fffffffffffffull) | 0x3ff0000000000000ull;
  double t = v.d * LOG_INV[idx] - 1.0;
  double poly = t * (1.0 + t * (-0.5 + t * (0.33333333333333333333 + t * (-0.25 + t * 0.2))));
  return (double)e * 0.693147180559945309417232121458176568 + LOG_C[idx] + poly;
}

static inline v128_t k_log_2(v128_t x) {
  uint64_t u0 = (uint64_t)wasm_i64x2_extract_lane(x, 0);
  uint64_t u1 = (uint64_t)wasm_i64x2_extract_lane(x, 1);
  uint32_t idx0 = (uint32_t)((u0 >> 45) & 127u);
  uint32_t idx1 = (uint32_t)((u1 >> 45) & 127u);
  v128_t exp_u64 = wasm_u64x2_shr(x, 52);
  v128_t exp_i32 = wasm_i32x4_sub(wasm_i32x4_shuffle(exp_u64, exp_u64, 0, 2, 0, 2), wasm_i32x4_splat(1023));
  v128_t ve = wasm_f64x2_convert_low_i32x4(exp_i32);
  v128_t m = wasm_v128_or(
    wasm_v128_and(x, wasm_i64x2_const(0x000fffffffffffffll, 0x000fffffffffffffll)),
    wasm_i64x2_const(0x3ff0000000000000ll, 0x3ff0000000000000ll)
  );
  v128_t inv = wasm_f64x2_make(LOG_INV[idx0], LOG_INV[idx1]);
  v128_t lc  = wasm_f64x2_make(LOG_C[idx0], LOG_C[idx1]);
  v128_t t = wasm_f64x2_sub(wasm_f64x2_mul(m, inv), wasm_f64x2_splat(1.0));
  // Degree-4 Taylor on |t| <= 1/256 gives < 2e-13 error (100% bit-exact even across f32 midpoints)
  v128_t p = wasm_f64x2_add(wasm_f64x2_splat(0.33333333333333333333), wasm_f64x2_mul(t, wasm_f64x2_splat(-0.25)));
  p = wasm_f64x2_add(wasm_f64x2_splat(-0.5), wasm_f64x2_mul(t, p));
  p = wasm_f64x2_add(wasm_f64x2_splat(1.0), wasm_f64x2_mul(t, p));
  p = wasm_f64x2_mul(t, p);
  return wasm_f64x2_add(
    wasm_f64x2_add(wasm_f64x2_mul(ve, wasm_f64x2_splat(0.693147180559945309417232121458176568)), lc),
    p
  );
}

static inline void k_log_4(v128_t xA, v128_t xB, v128_t* outA, v128_t* outB) {
  const v128_t maskM = wasm_i64x2_const(0x000fffffffffffffll, 0x000fffffffffffffll);
  const v128_t oneBits = wasm_i64x2_const(0x3ff0000000000000ll, 0x3ff0000000000000ll);
  const v128_t v1023 = wasm_i32x4_splat(1023);
  const v128_t v1 = wasm_f64x2_splat(1.0);
  const v128_t vm05 = wasm_f64x2_splat(-0.5);
  const v128_t v13 = wasm_f64x2_splat(0.33333333333333333333);
  const v128_t vm025 = wasm_f64x2_splat(-0.25);
  const v128_t vln2 = wasm_f64x2_splat(0.693147180559945309417232121458176568);

  uint64_t u0 = (uint64_t)wasm_i64x2_extract_lane(xA, 0);
  uint64_t u1 = (uint64_t)wasm_i64x2_extract_lane(xA, 1);
  uint64_t u2 = (uint64_t)wasm_i64x2_extract_lane(xB, 0);
  uint64_t u3 = (uint64_t)wasm_i64x2_extract_lane(xB, 1);
  uint32_t i0 = (uint32_t)((u0 >> 45) & 127u), i1 = (uint32_t)((u1 >> 45) & 127u);
  uint32_t i2 = (uint32_t)((u2 >> 45) & 127u), i3 = (uint32_t)((u3 >> 45) & 127u);

  v128_t eA = wasm_u64x2_shr(xA, 52), eB = wasm_u64x2_shr(xB, 52);
  v128_t ei = wasm_i32x4_sub(wasm_i32x4_shuffle(eA, eB, 0, 2, 4, 6), v1023);
  v128_t veA = wasm_f64x2_convert_low_i32x4(ei);
  v128_t veB = wasm_f64x2_convert_low_i32x4(wasm_i32x4_shuffle(ei, ei, 2, 3, 2, 3));

  v128_t mA = wasm_v128_or(wasm_v128_and(xA, maskM), oneBits);
  v128_t mB = wasm_v128_or(wasm_v128_and(xB, maskM), oneBits);
  v128_t tA = wasm_f64x2_sub(wasm_f64x2_mul(mA, wasm_f64x2_make(LOG_INV[i0], LOG_INV[i1])), v1);
  v128_t tB = wasm_f64x2_sub(wasm_f64x2_mul(mB, wasm_f64x2_make(LOG_INV[i2], LOG_INV[i3])), v1);

  v128_t pA = wasm_f64x2_add(v13, wasm_f64x2_mul(tA, vm025));
  v128_t pB = wasm_f64x2_add(v13, wasm_f64x2_mul(tB, vm025));
  pA = wasm_f64x2_mul(tA, wasm_f64x2_add(v1, wasm_f64x2_mul(tA, wasm_f64x2_add(vm05, wasm_f64x2_mul(tA, pA)))));
  pB = wasm_f64x2_mul(tB, wasm_f64x2_add(v1, wasm_f64x2_mul(tB, wasm_f64x2_add(vm05, wasm_f64x2_mul(tB, pB)))));

  *outA = wasm_f64x2_add(wasm_f64x2_add(wasm_f64x2_mul(veA, vln2), wasm_f64x2_make(LOG_C[i0], LOG_C[i1])), pA);
  *outB = wasm_f64x2_add(wasm_f64x2_add(wasm_f64x2_mul(veB, vln2), wasm_f64x2_make(LOG_C[i2], LOG_C[i3])), pB);
}

static inline double k_log1p(double x) {
  if (x > 1e-4) return k_log(1.0 + x);
  return x * (1.0 - x * (0.5 - x * (0.3333333333333333 - 0.25 * x)));
}

static inline double k_smooth(int n, double r) {
  return (double)(n + 1) - k_log(0.5 * k_log(r)) * 1.442695040888963407359924681001892137;
}

static inline v128_t k_smooth_2(int n, v128_t r) {
  v128_t lr = wasm_f64x2_mul(wasm_f64x2_splat(0.5), k_log_2(r));
  return wasm_f64x2_sub(
    wasm_f64x2_splat((double)(n + 1)),
    wasm_f64x2_mul(k_log_2(lr), wasm_f64x2_splat(1.442695040888963407359924681001892137))
  );
}

static inline void k_smooth_4(int n, v128_t rA, v128_t rB, double out[4]) {
  v128_t lA, lB, llA, llB;
  k_log_4(rA, rB, &lA, &lB);
  v128_t vhalf = wasm_f64x2_splat(0.5);
  k_log_4(wasm_f64x2_mul(vhalf, lA), wasm_f64x2_mul(vhalf, lB), &llA, &llB);
  v128_t vn = wasm_f64x2_splat((double)(n + 1));
  v128_t vl2e = wasm_f64x2_splat(1.442695040888963407359924681001892137);
  wasm_v128_store(out,     wasm_f64x2_sub(vn, wasm_f64x2_mul(llA, vl2e)));
  wasm_v128_store(out + 2, wasm_f64x2_sub(vn, wasm_f64x2_mul(llB, vl2e)));
}

// Fast accurate sin/cos via Cody-Waite range reduction mod pi/2.
static inline double k_sin_poly(double r) {
  double r2 = r * r;
  return r * (1.0 + r2 * (
    -0.16666666666666666667 + r2 * (
     0.00833333333333333333 + r2 * (
    -0.00019841269841269841 + r2 * (
     2.75573192239858906526e-6 + r2 * (
    -2.50521083854417187751e-8 + r2 * (
     1.60590438368216145994e-10)))))));
}

static inline double k_cos_poly(double r) {
  double r2 = r * r;
  return 1.0 + r2 * (
    -0.5 + r2 * (
     0.04166666666666666667 + r2 * (
    -0.00138888888888888889 + r2 * (
     2.48015873015873015873e-5 + r2 * (
    -2.75573192239858906526e-7 + r2 * (
     2.08767569878680989792e-9))))));
}

static inline v128_t k_sin_2(v128_t x) {
  v128_t kf = wasm_f64x2_nearest(wasm_f64x2_mul(x, wasm_f64x2_splat(0.636619772367581343075535053490057448)));
  v128_t r = wasm_f64x2_sub(
    wasm_f64x2_sub(x, wasm_f64x2_mul(kf, wasm_f64x2_splat(1.57079632673412561417))),
    wasm_f64x2_mul(kf, wasm_f64x2_splat(6.07710050650619224932e-11))
  );
  v128_t r2 = wasm_f64x2_mul(r, r);
  v128_t sp = wasm_f64x2_add(wasm_f64x2_splat(-2.50521083854417187751e-8), wasm_f64x2_mul(r2, wasm_f64x2_splat(1.60590438368216145994e-10)));
  sp = wasm_f64x2_add(wasm_f64x2_splat(2.75573192239858906526e-6), wasm_f64x2_mul(r2, sp));
  sp = wasm_f64x2_add(wasm_f64x2_splat(-0.00019841269841269841), wasm_f64x2_mul(r2, sp));
  sp = wasm_f64x2_add(wasm_f64x2_splat(0.00833333333333333333), wasm_f64x2_mul(r2, sp));
  sp = wasm_f64x2_add(wasm_f64x2_splat(-0.16666666666666666667), wasm_f64x2_mul(r2, sp));
  sp = wasm_f64x2_mul(r, wasm_f64x2_add(wasm_f64x2_splat(1.0), wasm_f64x2_mul(r2, sp)));

  v128_t cp = wasm_f64x2_add(wasm_f64x2_splat(-2.75573192239858906526e-7), wasm_f64x2_mul(r2, wasm_f64x2_splat(2.08767569878680989792e-9)));
  cp = wasm_f64x2_add(wasm_f64x2_splat(2.48015873015873015873e-5), wasm_f64x2_mul(r2, cp));
  cp = wasm_f64x2_add(wasm_f64x2_splat(-0.00138888888888888889), wasm_f64x2_mul(r2, cp));
  cp = wasm_f64x2_add(wasm_f64x2_splat(0.04166666666666666667), wasm_f64x2_mul(r2, cp));
  cp = wasm_f64x2_add(wasm_f64x2_splat(-0.5), wasm_f64x2_mul(r2, cp));
  cp = wasm_f64x2_add(wasm_f64x2_splat(1.0), wasm_f64x2_mul(r2, cp));

  v128_t k64 = wasm_i64x2_extend_low_i32x4(wasm_i32x4_trunc_sat_f64x2_zero(kf));
  v128_t use_cos = wasm_i64x2_ne(wasm_v128_and(k64, wasm_i64x2_const(1, 1)), wasm_i64x2_const(0, 0));
  v128_t sign = wasm_i64x2_shl(wasm_v128_and(k64, wasm_i64x2_const(2, 2)), 62);
  return wasm_v128_xor(wasm_v128_bitselect(cp, sp, use_cos), sign);
}

static inline double k_sin(double x) {
  const double INV_PIO2 = 0.636619772367581343075535053490057448;
  const double PIO2_HI  = 1.57079632673412561417;
  const double PIO2_LO  = 6.07710050650619224932e-11;
  double kf = k_rint(x * INV_PIO2);
  int64_t k = (int64_t)kf;
  double r = (x - kf * PIO2_HI) - kf * PIO2_LO;
  switch (k & 3) {
    case 0: return k_sin_poly(r);
    case 1: return k_cos_poly(r);
    case 2: return -k_sin_poly(r);
    default: return -k_cos_poly(r);
  }
}

static inline double k_cos(double x) {
  const double INV_PIO2 = 0.636619772367581343075535053490057448;
  const double PIO2_HI  = 1.57079632673412561417;
  const double PIO2_LO  = 6.07710050650619224932e-11;
  double kf = k_rint(x * INV_PIO2);
  int64_t k = (int64_t)kf;
  double r = (x - kf * PIO2_HI) - kf * PIO2_LO;
  switch (k & 3) {
    case 0: return k_cos_poly(r);
    case 1: return -k_sin_poly(r);
    case 2: return -k_cos_poly(r);
    default: return k_sin_poly(r);
  }
}

static inline double k_exp(double x) {
  if (x < -709.0) return 0.0;
  if (x > 709.0) return 1e308;
  const double INV_LN2 = 1.44269504088896340736;
  const double LN2_HI  = 0.69314718036912381649;
  const double LN2_LO  = 1.90821492927058770002e-10;
  double kf = k_rint(x * INV_LN2);
  int64_t k = (int64_t)kf;
  double r = (x - kf * LN2_HI) - kf * LN2_LO;
  double p = 1.0 + r * (1.0 + r * (0.5 + r * (
    0.16666666666666666667 + r * (
    0.04166666666666666667 + r * (
    0.00833333333333333333 + r * (
    0.00138888888888888889 + r * (
    0.00019841269841269841 + r * (
    2.48015873015873015873e-5))))))));
  union { double d; uint64_t u; } scale;
  scale.u = (uint64_t)(k + 1023) << 52;
  return p * scale.d;
}

static inline double k_pow_int(double base, int exp) {
  double res = 1.0;
  double b = base;
  int e = exp;
  while (e > 0) {
    if (e & 1) res *= b;
    b *= b;
    e >>= 1;
  }
  return res;
}

static inline double k_hypot2(double a, double b) {
  a = k_fabs(a);
  b = k_fabs(b);
  if (a < b) { double t = a; a = b; b = t; }
  if (a == 0.0) return 0.0;
  double r = b / a;
  return a * k_sqrt(1.0 + r * r);
}

static inline double k_hypot4(double a, double b, double c, double d) {
  double m = k_fabs(a);
  double t;
  t = k_fabs(b); if (t > m) m = t;
  t = k_fabs(c); if (t > m) m = t;
  t = k_fabs(d); if (t > m) m = t;
  if (m == 0.0) return 0.0;
  double im = 1.0 / m;
  double sa = a * im, sb = b * im, sc = c * im, sd = d * im;
  return m * k_sqrt(sa * sa + sb * sb + sc * sc + sd * sd);
}

// ---------- Band-Limited Shading (matches experiments/shade-reference.cjs) ----------

// Pairs sharing a phase use a single index. The three fast fades are
// functions of slope alone; the two slow ones depend on slope / sqrt(count).
typedef struct { float first, second; } Waves;
typedef struct { float sharp, fast, density; } Fades;
static Waves fast_wave[1025], slow_fade[1025];
static Fades fade[1025];
static float cosine[1025], brightness[1025];
static int shade_ready;

static void ensure_shade_tables(void) {
  if (shade_ready) return;
  const double pi = 3.14159265358979323846;
  for (int i = 0; i <= 1024; i++) {
    double phase = (pi / 512) * i;
    double h = .5 + .5 * k_cos(phase), h2 = h*h, h4 = h2*h2;
    fast_wave[i] = (Waves){.085*k_cos(2*phase), .23*h4*h4*h4*h2};
    cosine[i] = k_cos(phase);
    double t = -.175 * (i/64.) * (i/64.);
    fade[i] = (Fades){k_exp(t*pi*pi), k_exp(t*4*pi*pi), k_exp(t*.55*.55)};
    t *= .25 * 1.41 * 1.41;
    slow_fade[i] = (Waves){k_exp(t), k_exp(t*2.8*2.8)};
    brightness[i] = 1 - k_exp(-.135*i/8.);
  }
  shade_ready = 1;
}

static inline double k_fract(double v) {
  return v - __builtin_floor(v);
}

static inline double k_grain(int x, int y) {
  return k_fract(52.982 * k_fract((double)x * 0.06711 + (double)y * 0.005837));
}

static inline double mix_wave(double a, double b, double t) {
  return a + (b-a)*t;
}

static inline double cos_tbl(double angle) {
  // Add one turn so the small negative angles near count zero truncate down.
  double pos = 1024 + angle * (512 / 3.14159265358979323846);
  int i = (int)pos & 1023;
  return mix_wave(cosine[i], cosine[i+1], pos - __builtin_floor(pos));
}

EXPORT void build_newton_table(
  const float* lutR, const float* lutG, const float* lutB, float* nTbl
) {
  for (int n = 0; n < 40; n++) {
    double val = 0.5 + 0.5 * k_cos((double)n * 1.33);
    if (val < 0.0) val = 0.0;
    else if (val > 1.0) val = 1.0;
    int ci = (int)(val * 1023.0 + 0.5);
    double lv = (double)(n + 1) * 0.084;
    if (lv > 1.0) lv = 1.0;
    float r = (float)((double)lutR[ci] * lv);
    float g = (float)((double)lutG[ci] * lv);
    float b = (float)((double)lutB[ci] * lv);
    nTbl[(n << 2) + 0] = r; nTbl[(n << 2) + 1] = g;         nTbl[(n << 2) + 2] = b;         nTbl[(n << 2) + 3] = 0.0f;
    nTbl[((40 + n) << 2) + 0] = r; nTbl[((40 + n) << 2) + 1] = g * 0.47f; nTbl[((40 + n) << 2) + 2] = b;         nTbl[((40 + n) << 2) + 3] = 0.0f;
    nTbl[((80 + n) << 2) + 0] = r; nTbl[((80 + n) << 2) + 1] = g;         nTbl[((80 + n) << 2) + 2] = b * 1.75f; nTbl[((80 + n) << 2) + 3] = 0.0f;
  }
  // Index 120 is the uncoloured background for poles and unresolved pixels.
  for (int i = 0; i < 4; i++) nTbl[120*4+i] = 0;
}

// ---------- Shading Helpers ----------

static inline uint32_t xorshift32(uint32_t s) {
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  return s;
}

static inline uint32_t pack_rgba_f64(double r, double g, double b) {
  const v128_t v0 = wasm_f64x2_const(0.0, 0.0);
  const v128_t v255 = wasm_f64x2_splat(255.0);
  v128_t rg = wasm_f64x2_pmin(wasm_f64x2_pmax(wasm_f64x2_nearest(wasm_f64x2_make(r, g)), v0), v255);
  v128_t rgi = wasm_i32x4_trunc_sat_f64x2_zero(rg);
  uint32_t ur = (uint32_t)wasm_i32x4_extract_lane(rgi, 0);
  uint32_t ug = (uint32_t)wasm_i32x4_extract_lane(rgi, 1);
  double bc = k_rint(b);
  uint32_t ub = !(bc > 0.0) ? 0u : (bc >= 255.0 ? 255u : (uint32_t)(int)bc);
  return ur | (ug << 8) | (ub << 16) | 0xff000000u;
}

static inline void shade_pixel_bl(
  uint8_t* dst, double count, double slope, const float* pal, int x, int y, double wave
) {
  double base = 2.0 + 10.0 * k_grain(x, y) + wave;
  if (__builtin_expect(count < 0.0, 0)) {
    *(uint32_t*)dst = pack_rgba_f64(base, base + 3.0, base + 10.0);
    return;
  }
  double root = k_sqrt(count > .01 ? count : .01), angle = 2.82*root - .18;
  double pos = count * 512;
  int i = (int)pos & 1023;
  double t = pos - __builtin_floor(pos);
  double ripple = mix_wave(fast_wave[i].first, fast_wave[i+1].first, t);
  double line = mix_wave(fast_wave[i].second, fast_wave[i+1].second, t);

  pos = __builtin_wasm_min_f64(slope*64, 1023.);
  i = (int)pos; t = pos - i;
  double sharp = mix_wave(fade[i].sharp, fade[i+1].sharp, t);
  double fast = mix_wave(fade[i].fast, fade[i+1].fast, t);
  // The first palette colour's fourth lane holds the preview pixel scale (zero at full size).
  if (pal[3] > 0) {
    pos = __builtin_wasm_min_f64(slope * pal[3] * 64, 1023.);
    i = (int)pos; t = pos - i;
  }
  double density = mix_wave(fade[i].density, fade[i+1].density, t);
  pos = __builtin_wasm_min_f64(slope*128/root, 1023.);
  i = (int)pos; t = pos - i;
  double slow = mix_wave(slow_fade[i].first, slow_fade[i+1].first, t);
  double slow28 = mix_wave(slow_fade[i].second, slow_fade[i+1].second, t);

  double value = .4343735 + .34*cos_tbl(angle)*slow + .17*cos_tbl(2.8*angle)*slow28
    + ripple*fast + (line-.0343735)*sharp;
  value = 4 * __builtin_wasm_max_f64(0, __builtin_wasm_min_f64(1, value));
  pos = __builtin_wasm_min_f64(count*8, 1023.);
  i = (int)pos;
  double level = mix_wave(brightness[i], brightness[i+1], pos-i) * (.25 + .75*density);
  int k = (int)value;
  if (k > 3) k = 3;
  t = value - (double)k;
  const float* p0 = pal + (k << 2);
  const float* p1 = p0 + 4;
  v128_t lo = wasm_v128_load(p0), hi = wasm_v128_load(p1);
  v128_t ink = wasm_f32x4_add(lo, wasm_f32x4_mul(wasm_f32x4_sub(hi, lo), wasm_f32x4_splat(t)));
  v128_t ground = wasm_f32x4_add(wasm_f32x4_splat(base), wasm_f32x4_const(0,3,10,256));
  v128_t rgb = wasm_f32x4_add(ground, wasm_f32x4_mul(ink, wasm_f32x4_splat(level)));
  v128_t rounded = wasm_i32x4_trunc_sat_f32x4(wasm_f32x4_nearest(rgb));
  v128_t short_rgb = wasm_i16x8_narrow_i32x4(rounded,rounded);
  wasm_v128_store32_lane(dst, wasm_u8x16_narrow_i16x8(short_rgb,short_rgb), 0);
}

static inline double slope_step(double c, double nb) {
  if (nb < 0.0) return 40.0;
  double d = k_fabs(nb - c);
  return d < 40.0 ? d : 40.0;
}

static void shade_row_const_wave(
  uint8_t* dst, const double* cur, const double* prev, const double* next,
  int w, int y, const float* pal, double wave
) {
  for (int x = 0; x < w; x++) {
    double c = cur[x];
    double slope = 0.0;
    if (c >= 0.0) {
      double sum = 0.0;
      int cnt = 0;
      if (x > 0) { sum += slope_step(c, cur[x - 1]); cnt++; }
      if (x + 1 < w) { sum += slope_step(c, cur[x + 1]); cnt++; }
      if (prev) { sum += slope_step(c, prev[x]); cnt++; }
      if (next) { sum += slope_step(c, next[x]); cnt++; }
      if (cnt > 0) slope = sum / (double)cnt;
    }
    shade_pixel_bl(dst + (x << 2), c, slope, pal, x, y, wave);
  }
}

static void shade_row_shallow_wave(
  uint8_t* dst, const double* cur, const double* prev, const double* next,
  int w, int y, const float* pal, double cx, double hw, double py8, double unit
) {
  int sinStep = unit < 0.015 ? 4 : 1;
  if (sinStep == 1) {
    for (int x = 0; x < w; x++) {
      double c = cur[x];
      double slope = 0.0;
      if (c >= 0.0) {
        double sum = 0.0; int cnt = 0;
        if (x > 0) { sum += slope_step(c, cur[x - 1]); cnt++; }
        if (x + 1 < w) { sum += slope_step(c, cur[x + 1]); cnt++; }
        if (prev) { sum += slope_step(c, prev[x]); cnt++; }
        if (next) { sum += slope_step(c, next[x]); cnt++; }
        if (cnt > 0) slope = sum / (double)cnt;
      }
      double px = cx + ((double)x - hw) * unit;
      double wave = 3.0 * k_sin(px * 7.0 + k_sin(py8 + px));
      shade_pixel_bl(dst + (x << 2), c, slope, pal, x, y, wave);
    }
    return;
  }
  double px0 = cx - hw * unit;
  double w0 = 3.0 * k_sin(px0 * 7.0 + k_sin(py8 + px0));
  for (int x = 0; x < w; ) {
    int nx = x + 4 < w ? x + 4 : w;
    double px1 = cx + ((double)nx - hw) * unit;
    double w1 = 3.0 * k_sin(px1 * 7.0 + k_sin(py8 + px1));
    double dw = (w1 - w0) / (double)(nx - x);
    double wave = w0;
    for (; x < nx; x++, wave += dw) {
      double c = cur[x];
      double slope = 0.0;
      if (c >= 0.0) {
        double sum = 0.0; int cnt = 0;
        if (x > 0) { sum += slope_step(c, cur[x - 1]); cnt++; }
        if (x + 1 < w) { sum += slope_step(c, cur[x + 1]); cnt++; }
        if (prev) { sum += slope_step(c, prev[x]); cnt++; }
        if (next) { sum += slope_step(c, next[x]); cnt++; }
        if (cnt > 0) slope = sum / (double)cnt;
      }
      shade_pixel_bl(dst + (x << 2), c, slope, pal, x, y, wave);
    }
    w0 = w1;
  }
}

EXPORT void shade_counts_bl(
  uint8_t* pxs, const double* counts, int w, int h, int y0,
  const float* pal, double cx, double cy, double unit, double full_hh,
  int preview, int is_deep, double deep_wave
) {
  ensure_shade_tables();
  double hw = (double)w * 0.5;
  for (int ry = 0; ry < h; ry++) {
    const double* cur = counts + ry * w;
    const double* prev = ry > 0 ? (cur - w) : (const double*)0;
    const double* next = ry + 1 < h ? (cur + w) : (const double*)0;
    uint8_t* row = pxs + ((ry * w) << 2);
    int y = y0 + ry;
    if (preview || is_deep) {
      shade_row_const_wave(row, cur, prev, next, w, y, pal, preview ? 0.0 : deep_wave);
    } else {
      double py = cy + ((double)y - full_hh) * unit;
      shade_row_shallow_wave(row, cur, prev, next, w, y, pal, cx, hw, py * 8.0, unit);
    }
  }
}

// ---------- 512-bit Fixed-Point (448 fractional bits) Reference Orbit ----------
// Represents signed two's-complement numbers in 16 x uint32_t limbs (little-endian):
// limbs 0..13 = fractional bits 0..447, limbs 14..15 = signed integer bits 448..511.

static inline int fp512_abs(const uint32_t a[16], uint32_t mag[16]) {
  int neg = (int)(a[15] >> 31);
  if (!neg) {
    for (int i = 0; i < 16; i++) mag[i] = a[i];
    return 0;
  }
  uint64_t carry = 1;
  for (int i = 0; i < 16; i++) {
    uint64_t v = (uint64_t)(~a[i]) + carry;
    mag[i] = (uint32_t)v;
    carry = v >> 32;
  }
  return 1;
}

static inline void fp512_neg(uint32_t a[16]) {
  uint64_t carry = 1;
  for (int i = 0; i < 16; i++) {
    uint64_t v = (uint64_t)(~a[i]) + carry;
    a[i] = (uint32_t)v;
    carry = v >> 32;
  }
}

static inline void fp512_add(uint32_t dst[16], const uint32_t a[16], const uint32_t b[16]) {
  uint64_t carry = 0;
  for (int i = 0; i < 16; i++) {
    uint64_t v = (uint64_t)a[i] + (uint64_t)b[i] + carry;
    dst[i] = (uint32_t)v;
    carry = v >> 32;
  }
}

// Convert signed 512-bit fixed-point (448 frac bits) to exact IEEE-754 double.
static inline double fp512_to_double(const uint32_t a[16]) {
  uint32_t m[16];
  int neg = fp512_abs(a, m);
  int top = 15;
  while (top >= 0 && m[top] == 0) top--;
  if (top < 0) return 0.0;

  // Build 64-bit normalized significand with bit 63 set
  int lz = __builtin_clz(m[top]);
  int msb_bit = top * 32 + (31 - lz); // bit position of MSB (bit 448 = 1.0)
  int exp = msb_bit - 448;

  uint64_t hi = ((uint64_t)m[top]) << (32 + lz);
  if (top >= 1) {
    hi |= ((uint64_t)m[top - 1]) << lz;
  }
  uint32_t rem_word = 0;
  int sticky_top = top - 2;
  if (lz > 0 && top >= 2) {
    hi |= ((uint64_t)m[top - 2]) >> (32 - lz);
    rem_word = m[top - 2] << lz;
    sticky_top = top - 3;
  } else if (lz == 0 && top >= 2) {
    rem_word = m[top - 2];
    sticky_top = top - 3;
  }

  // Round 64-bit `hi` (bit 63 = 1) to 53-bit significand (bits 63..11)
  uint64_t sig = hi >> 11; // 53 bits, bit 52 set
  uint64_t round_bits = hi & 0x7ffull;
  uint64_t sticky = rem_word;
  for (int i = sticky_top; i >= 0; i--) sticky |= m[i];

  // Round to nearest, ties to even
  if (round_bits > 0x400ull || (round_bits == 0x400ull && (sticky != 0 || (sig & 1ull)))) {
    sig++;
    if (sig == (1ull << 53)) {
      sig >>= 1;
      exp++;
    }
  }

  union { double d; uint64_t u; } out;
  int biased = exp + 1023;
  if (biased <= 0) return 0.0;
  out.u = ((uint64_t)neg << 63) | ((uint64_t)biased << 52) | (sig & 0x000fffffffffffffull);
  return out.d;
}

// Square 15-limb unsigned integer (|x| < 16 => limb 15 is 0) into 30 limbs.
static inline void u480_sqr(const uint32_t a[15], uint32_t out[30]) {
  uint64_t acc[30];
  for (int i = 0; i < 30; i++) acc[i] = 0;

  // Off-diagonal products (will be doubled)
  for (int i = 0; i < 15; i++) {
    uint64_t ai = a[i];
    if (ai == 0) continue;
    uint64_t carry = 0;
    for (int j = i + 1; j < 15; j++) {
      uint64_t prod = ai * (uint64_t)a[j] + acc[i + j] + carry;
      acc[i + j] = prod & 0xffffffffull;
      carry = prod >> 32;
    }
    acc[i + 15] += carry;
  }
  // Double off-diagonal and add diagonal squares
  uint64_t carry = 0;
  for (int i = 0; i < 30; i++) {
    uint64_t v = (acc[i] << 1) + carry;
    // A full diagonal square plus the doubled cross term can need 65 bits.
    uint64_t ai = (i & 1) ? 0 : a[i >> 1];
    uint64_t square = ai * ai;
    v += (uint32_t)square;
    out[i] = (uint32_t)v;
    carry = (square >> 32) + (v >> 32);
  }
}

// Multiply two 15-limb unsigned integers into 30 limbs.
static inline void u480_mul(const uint32_t a[15], const uint32_t b[15], uint32_t out[30]) {
  for (int i = 0; i < 30; i++) out[i] = 0;
  for (int i = 0; i < 15; i++) {
    uint64_t ai = a[i];
    if (ai == 0) continue;
    uint64_t carry = 0;
    for (int j = 0; j < 15; j++) {
      uint64_t prod = ai * (uint64_t)b[j] + (uint64_t)out[i + j] + carry;
      out[i + j] = (uint32_t)prod;
      carry = prod >> 32;
    }
    out[i + 15] = (uint32_t)carry;
  }
}

// Exact signed arithmetic shift right by 448 bits (14 limbs) of a signed magnitude (neg, mag[30]).
static inline void signed_u960_shr448(int neg, const uint32_t mag[30], uint32_t dst[16]) {
  if (!neg) {
    for (int i = 0; i < 16; i++) dst[i] = mag[i + 14];
  } else {
    uint32_t low_or = 0;
    for (int i = 0; i < 14; i++) low_or |= mag[i];
    uint64_t carry = (low_or != 0) ? 1 : 0;
    for (int i = 0; i < 16; i++) {
      uint64_t v = (uint64_t)mag[i + 14] + carry;
      dst[i] = (uint32_t)v;
      carry = v >> 32;
    }
    fp512_neg(dst);
  }
}

// A worker owns one reference pair. Replacing either orbit invalidates
// any prefix or return map derived from its previous contents.
static int reuse_setup;

// Resumable exact 448-bit fixed-point reference orbit into interleaved `out[2*(end+1)]`.
// State `st[100]`: x[0..15], y[16..31], cr[32..47], ci[48..63], ox[64..79], oy[80..95],
// power[96], lam[97], period[98], escape index + 1[99].
// Returns `last` index.
EXPORT int compute_deep_orbit_resumable(
  int kind, uint32_t* st, int start_n, int end, double* out
) {
  if (!start_n) reuse_setup = 0;
  if (start_n > 0) {
    if (st[99]) return (int)st[99] - 1;
    int per = (int)st[98];
    if (per > 0) {
      for (int k = start_n + 1; k <= end; k++) {
        int src = k - per;
        out[k << 1] = out[src << 1];
        out[(k << 1) + 1] = out[(src << 1) + 1];
      }
      return end;
    }
  }
  uint32_t x[16], y[16], cr[16], ci[16], ox[16], oy[16];
  for (int i = 0; i < 16; i++) {
    x[i] = st[i];
    y[i] = st[16 + i];
    cr[i] = st[32 + i];
    ci[i] = st[48 + i];
    ox[i] = (start_n == 0) ? x[i] : st[64 + i];
    oy[i] = (start_n == 0) ? y[i] : st[80 + i];
  }
  int power = (start_n == 0) ? 1 : (int)st[96];
  int lam = (start_n == 0) ? 0 : (int)st[97];
  if (start_n == 0) {
    st[98] = 0u;
    st[99] = 0u;
    double u0 = fp512_to_double(x), v0 = fp512_to_double(y);
    out[0] = u0; out[1] = v0;
    if (end == 0 || u0 * u0 + v0 * v0 >= 256.0) {
      if (u0 * u0 + v0 * v0 >= 256.0) st[99] = 1u;
      return 0;
    }
  }

  for (int n = start_n; n < end; n++) {
    uint32_t mx[16], my[16];
    int sx = fp512_abs(x, mx);
    int sy = fp512_abs(y, my);

    uint32_t xx[30], yy[30], xy[30];
    u480_sqr(mx, xx);
    u480_sqr(my, yy);
    u480_mul(mx, my, xy);

    int cmp = 0;
    for (int i = 29; i >= 0; i--) {
      if (xx[i] != yy[i]) { cmp = (xx[i] > yy[i]) ? 1 : -1; break; }
    }
    uint32_t diff[30];
    int diff_neg = 0;
    if (cmp >= 0) {
      int64_t borrow = 0;
      for (int i = 0; i < 30; i++) {
        int64_t d = (int64_t)xx[i] - (int64_t)yy[i] - borrow;
        if (d < 0) { d += 0x100000000ll; borrow = 1; } else { borrow = 0; }
        diff[i] = (uint32_t)d;
      }
      diff_neg = 0;
    } else {
      int64_t borrow = 0;
      for (int i = 0; i < 30; i++) {
        int64_t d = (int64_t)yy[i] - (int64_t)xx[i] - borrow;
        if (d < 0) { d += 0x100000000ll; borrow = 1; } else { borrow = 0; }
        diff[i] = (uint32_t)d;
      }
      diff_neg = 1;
    }
    uint32_t next_x[16];
    signed_u960_shr448(diff_neg, diff, next_x);
    fp512_add(next_x, next_x, cr);

    uint32_t two_xy[30];
    uint32_t c2 = 0, nonzero = 0;
    for (int i = 0; i < 30; i++) {
      uint32_t w = xy[i];
      nonzero |= w;
      two_xy[i] = (w << 1) | c2;
      c2 = w >> 31;
    }
    int prod_neg = (nonzero != 0) ? (sx ^ sy) : 0;
    if (kind == 4) {
      if (nonzero != 0) prod_neg ^= 1;
    } else if (kind == 3) {
      prod_neg = 0;
    }
    uint32_t next_y[16];
    signed_u960_shr448(prod_neg, two_xy, next_y);
    fp512_add(next_y, next_y, ci);

    for (int i = 0; i < 16; i++) {
      x[i] = next_x[i];
      y[i] = next_y[i];
    }

    int nn = n + 1;
    double u = fp512_to_double(x);
    double v = fp512_to_double(y);
    out[nn << 1] = u;
    out[(nn << 1) + 1] = v;
    if (u * u + v * v >= 256.0) {
      st[99] = (uint32_t)nn + 1;
      return nn;
    }

    lam++;
    if (__builtin_expect(x[14] == ox[14] && y[14] == oy[14] && x[0] == ox[0] && y[0] == oy[0], 0)) {
      int eq = 1;
      for (int i = 1; i < 16; i++) {
        if (x[i] != ox[i] || y[i] != oy[i]) { eq = 0; break; }
      }
      if (eq) {
        st[98] = (uint32_t)lam;
        for (int k = nn + 1; k <= end; k++) {
          int src = k - lam;
          out[k << 1] = out[src << 1];
          out[(k << 1) + 1] = out[(src << 1) + 1];
        }
        return end;
      }
    }
    if (lam == power) {
      for (int i = 0; i < 16; i++) { ox[i] = x[i]; oy[i] = y[i]; }
      if (power < 4096) power <<= 1;
      lam = 0;
    }
  }
  for (int i = 0; i < 16; i++) {
    st[i] = x[i]; st[16 + i] = y[i];
    st[64 + i] = ox[i]; st[80 + i] = oy[i];
  }
  st[96] = (uint32_t)power;
  st[97] = (uint32_t)lam;
  return end;
}

EXPORT int compute_deep_orbit(
  int kind, const uint32_t* x0_in, const uint32_t* y0_in,
  const uint32_t* cr_in, const uint32_t* ci_in,
  int end, double* out
) {
  uint32_t st[100];
  for (int i = 0; i < 16; i++) {
    st[i] = x0_in[i];
    st[16 + i] = y0_in[i];
    st[32 + i] = cr_in[i];
    st[48 + i] = ci_in[i];
  }
  return compute_deep_orbit_resumable(kind, st, 0, end, out);
}

// A rebase to a rounded near-zero sum cannot recover cancelled bits.
// Retry the original pixel from its fixed-point coordinates, before shading.
static uint32_t retry_origin[64];
static double* retry_orbit;
static double centre_x, centre_y;
static int cancelled;

EXPORT void set_deep_origin(int kind, const uint32_t* state, double* scratch) {
  for (int i = 0; i < 64; i++) retry_origin[i] = state[i];
  const uint32_t* centre = state + (kind == 1 || kind == 2 ? 0 : 32);
  centre_x = fp512_to_double(centre);
  centre_y = fp512_to_double(centre+16);
  retry_orbit = scratch;
}

// Add round(delta * 2^448) without first rounding the camera to binary64.
static void add_displacement(uint32_t* p, double delta) {
  if (delta == 0) return;
  union { double d; uint64_t bits; } value = { k_fabs(delta) };
  int shift = (int)(value.bits >> 52) - 1023 + 448 - 52;
  if (shift < -53 || shift >= 512) return;
  uint64_t sig = (1ull << 52) | (value.bits & ((1ull << 52)-1));
  if (shift < 0) {
    sig = (sig + (1ull << (-shift-1)) - (delta < 0)) >> -shift;
    shift = 0;
  }
  uint32_t d[16] = {0};
  int i = shift >> 5, b = shift & 31;
  d[i] = (uint32_t)(sig << b);
  if (i+1 < 16) d[i+1] = (uint32_t)(sig >> (32-b));
  if (b && i+2 < 16) d[i+2] = (uint32_t)(sig >> (64-b));
  if (delta < 0) fp512_neg(d);
  fp512_add(p, p, d);
}

static int near_real_axis(int kind, double dy) {
  return (kind == 0 || kind >= 3) && k_fabs(centre_y + dy) <= 1e-11 * k_fabs(dy);
}

static int near_imag_axis(int kind, double dx) {
  return (kind == 0 || kind >= 3) && k_fabs(centre_x + dx) <= 1e-11 * k_fabs(dx);
}

static __attribute__((noinline)) double retry_count(int kind, double dx, double dy, int end) {
  uint32_t args[64];
  for (int i = 0; i < 64; i++) args[i] = retry_origin[i];
  int parameter = kind == 0 || kind >= 3;
  uint32_t* px = args + (parameter ? 32 : 0);
  add_displacement(px, dx);
  add_displacement(px+16, dy);
  if (parameter) {
    uint32_t imag = 0, low = 0;
    for (int i = 0; i < 16; i++) imag |= px[16+i];
    for (int i = 0; i < 13; i++) low |= px[i];
    // Real c in [-2,1/4] stays real and bounded for all three maps.
    int64_t whole = (int64_t)(((uint64_t)px[15] << 32) | px[14]);
    if (!imag && whole == -3) {
      // Just outside the real tip use the exact local reference c = -2.
      // For c = -2-t, z2 = 2 + 3t + t² and subsequent deltas grow
      // monotonically. Subtract the tip on the fixed grid before rounding.
      px[14] += 2;
      double t = -fp512_to_double(px), d = t * (3+t);
      for (int i = 2; i <= end; i++) {
        if (d >= 14) return k_smooth(i, (2+d)*(2+d));
        d = d*(4+d) - t;
      }
      return -2;
    }
    if (!imag && whole >= -2 && (whole < 0 || (whole == 0 &&
        (px[13] < 0x40000000u || (px[13] == 0x40000000u && !low))))) return -1;
  }
  int n = compute_deep_orbit(kind, args, args+16, args+32, args+48, end, retry_orbit);
  double u = retry_orbit[2*n], v = retry_orbit[2*n+1], r = u*u + v*v;
  return r >= 256 ? k_smooth(n, r) : -2;
}

static inline void watch_rebase(v128_t r, v128_t delta2) {
  cancelled |= wasm_v128_any_true(wasm_f64x2_lt(r, wasm_f64x2_mul(delta2, wasm_f64x2_splat(1e-20))));
}

// ---------- Deep Perturbation Escape-Time (kind = 0, 1, 2) ----------

// Scalar finisher for a single pixel from arbitrary state (x, y, m, n, base).
// Returns smooth count >= 0 on escape, -1.0 on detected periodic interior, -2.0 on timeout.
static inline __attribute__((always_inline)) double deep_scalar_finish_t(
  int mandel, double x, double y, double dcx, double dcy,
  int m, int n, int end,
  const double* base, int blast,
  const double* zero, int zlast
) {
  double zr = base[m << 1], zi = base[(m << 1) + 1];
  double ox = 0.0, oy = 0.0, ozr = 1e300, ozi = 1e300;
  int per = 16, step = 0;
  for (; n <= end; n++) {
    double p = zr + zr + x, q = zi + zi + y;
    double nx = p * x - q * y;
    double ny = p * y + q * x;
    if (mandel) { nx += dcx; ny += dcy; }
    x = nx; y = ny;
    m++;
    zr = base[m << 1]; zi = base[(m << 1) + 1];
    double u = zr + x, v = zi + y;
    double r = u * u + v * v;
    if (r >= 256.0) return k_smooth(n, r);
    if (r < x * x + y * y || m == blast) {
      cancelled |= r < 1e-20 * (x*x + y*y);
      x = u; y = v; m = 0;
      base = zero; blast = zlast;
      zr = base[0]; zi = base[1];
    }
    if (__builtin_expect(zr == ozr && zi == ozi, 0)) {
      double tol = (k_fabs(x) + k_fabs(y)) * 1e-10;
      if (k_fabs(x - ox) <= tol && k_fabs(y - oy) <= tol) return -1.0;
    }
    if (++step == per) {
      ox = x; oy = y; ozr = zr; ozi = zi;
      step = 0;
      if (per < 2048) per <<= 1;
    }
  }
  return -2.0;
}

static __attribute__((noinline)) double deep_scalar_m0(
  double x, double y, int m, int n, int end,
  const double* base, int blast, const double* zero, int zlast
) {
  return deep_scalar_finish_t(0, x, y, 0.0, 0.0, m, n, end, base, blast, zero, zlast);
}

static __attribute__((noinline)) double deep_scalar_m1(
  double x, double y, double dcx, double dcy, int m, int n, int end,
  const double* base, int blast, const double* zero, int zlast
) {
  return deep_scalar_finish_t(1, x, y, dcx, dcy, m, n, end, base, blast, zero, zlast);
}

static inline v128_t load_pair_orbit(const double* b0, int m0, const double* b1, int m1, v128_t* out_zi) {
  v128_t z0 = wasm_v128_load(b0 + (m0 << 1));
  v128_t z1 = wasm_v128_load(b1 + (m1 << 1));
  *out_zi = wasm_i64x2_shuffle(z0, z1, 1, 3);
  return wasm_i64x2_shuffle(z0, z1, 0, 2);
}

// 2-wide SIMD128 finisher for two active pixels with independent (m, base).
static inline __attribute__((always_inline)) void deep_pair_finish_t(
  int mandel,
  double x0, double y0, double dcx0, double dcy0, int m0, const double* b0, int bl0,
  double x1, double y1, double dcx1, double dcy1, int m1, const double* b1, int bl1,
  int n, int end, const double* zero, int zlast,
  double* out0, double* out1
) {
  v128_t x = wasm_f64x2_make(x0, x1);
  v128_t y = wasm_f64x2_make(y0, y1);
  v128_t dcx = wasm_f64x2_make(dcx0, dcx1);
  v128_t dcy = wasm_f64x2_make(dcy0, dcy1);
  const v128_t v256 = wasm_f64x2_splat(256.0);

  v128_t vZi, vZr = load_pair_orbit(b0, m0, b1, m1, &vZi);
  v128_t ox = wasm_f64x2_const(0.0, 0.0), oy = wasm_f64x2_const(0.0, 0.0);
  v128_t ozr = wasm_f64x2_splat(1e300), ozi = wasm_f64x2_splat(1e300);
  const v128_t vtol = wasm_f64x2_splat(1e-10);
  int per = 16, step = 0;

  for (; n <= end; n++) {
    v128_t p = wasm_f64x2_add(wasm_f64x2_add(vZr, vZr), x);
    v128_t q = wasm_f64x2_add(wasm_f64x2_add(vZi, vZi), y);
    v128_t nx = wasm_f64x2_sub(wasm_f64x2_mul(p, x), wasm_f64x2_mul(q, y));
    v128_t ny = wasm_f64x2_add(wasm_f64x2_mul(p, y), wasm_f64x2_mul(q, x));
    if (mandel) { nx = wasm_f64x2_add(nx, dcx); ny = wasm_f64x2_add(ny, dcy); }
    x = nx; y = ny;
    m0++; m1++;

    vZr = load_pair_orbit(b0, m0, b1, m1, &vZi);
    v128_t u = wasm_f64x2_add(vZr, x);
    v128_t v = wasm_f64x2_add(vZi, y);
    v128_t r = wasm_f64x2_add(wasm_f64x2_mul(u, u), wasm_f64x2_mul(v, v));
    v128_t dz2 = wasm_f64x2_add(wasm_f64x2_mul(x, x), wasm_f64x2_mul(y, y));

    v128_t esc = wasm_f64x2_ge(r, v256);
    v128_t reb = wasm_f64x2_lt(r, dz2);
    if (__builtin_expect(wasm_v128_any_true(wasm_v128_or(esc, reb)) | (m0 == bl0) | (m1 == bl1), 0)) {
      int em = wasm_i64x2_bitmask(esc);
      int rm = wasm_i64x2_bitmask(reb);
      watch_rebase(r, dz2);
      if (em == 3) {
        v128_t sm = k_smooth_2(n, r);
        *out0 = wasm_f64x2_extract_lane(sm, 0);
        *out1 = wasm_f64x2_extract_lane(sm, 1);
        return;
      }
      if (em == 1) {
        *out0 = k_smooth(n, wasm_f64x2_extract_lane(r, 0));
        double sx1 = wasm_f64x2_extract_lane(x, 1), sy1 = wasm_f64x2_extract_lane(y, 1);
        if ((rm & 2) || m1 == bl1) {
          sx1 = wasm_f64x2_extract_lane(u, 1); sy1 = wasm_f64x2_extract_lane(v, 1);
          m1 = 0; b1 = zero; bl1 = zlast;
        }
        *out1 = mandel
          ? deep_scalar_m1(sx1, sy1, dcx1, dcy1, m1, n + 1, end, b1, bl1, zero, zlast)
          : deep_scalar_m0(sx1, sy1, m1, n + 1, end, b1, bl1, zero, zlast);
        return;
      }
      if (em == 2) {
        *out1 = k_smooth(n, wasm_f64x2_extract_lane(r, 1));
        double sx0 = wasm_f64x2_extract_lane(x, 0), sy0 = wasm_f64x2_extract_lane(y, 0);
        if ((rm & 1) || m0 == bl0) {
          sx0 = wasm_f64x2_extract_lane(u, 0); sy0 = wasm_f64x2_extract_lane(v, 0);
          m0 = 0; b0 = zero; bl0 = zlast;
        }
        *out0 = mandel
          ? deep_scalar_m1(sx0, sy0, dcx0, dcy0, m0, n + 1, end, b0, bl0, zero, zlast)
          : deep_scalar_m0(sx0, sy0, m0, n + 1, end, b0, bl0, zero, zlast);
        return;
      }
      if ((rm & 1) || m0 == bl0) {
        x = wasm_f64x2_replace_lane(x, 0, wasm_f64x2_extract_lane(u, 0));
        y = wasm_f64x2_replace_lane(y, 0, wasm_f64x2_extract_lane(v, 0));
        m0 = 0; b0 = zero; bl0 = zlast;
      }
      if ((rm & 2) || m1 == bl1) {
        x = wasm_f64x2_replace_lane(x, 1, wasm_f64x2_extract_lane(u, 1));
        y = wasm_f64x2_replace_lane(y, 1, wasm_f64x2_extract_lane(v, 1));
        m1 = 0; b1 = zero; bl1 = zlast;
      }
      vZr = wasm_f64x2_make(b0[m0 << 1], b1[m1 << 1]);
      vZi = wasm_f64x2_make(b0[(m0 << 1) + 1], b1[(m1 << 1) + 1]);
    }
    v128_t zeq = wasm_v128_and(wasm_f64x2_eq(vZr, ozr), wasm_f64x2_eq(vZi, ozi));
    if (__builtin_expect(wasm_v128_any_true(zeq), 0)) {
      v128_t tol = wasm_f64x2_mul(wasm_f64x2_add(wasm_f64x2_abs(x), wasm_f64x2_abs(y)), vtol);
      v128_t hit = wasm_v128_and(zeq, wasm_v128_and(
        wasm_f64x2_le(wasm_f64x2_abs(wasm_f64x2_sub(x, ox)), tol),
        wasm_f64x2_le(wasm_f64x2_abs(wasm_f64x2_sub(y, oy)), tol)
      ));
      if (__builtin_expect(wasm_v128_any_true(hit), 0)) {
        int pm = wasm_i64x2_bitmask(hit);
        if (pm == 3) { *out0 = -1.0; *out1 = -1.0; return; }
        if (pm == 1) {
          *out0 = -1.0;
          *out1 = mandel
            ? deep_scalar_m1(wasm_f64x2_extract_lane(x, 1), wasm_f64x2_extract_lane(y, 1), dcx1, dcy1, m1, n + 1, end, b1, bl1, zero, zlast)
            : deep_scalar_m0(wasm_f64x2_extract_lane(x, 1), wasm_f64x2_extract_lane(y, 1), m1, n + 1, end, b1, bl1, zero, zlast);
          return;
        }
        *out1 = -1.0;
        *out0 = mandel
          ? deep_scalar_m1(wasm_f64x2_extract_lane(x, 0), wasm_f64x2_extract_lane(y, 0), dcx0, dcy0, m0, n + 1, end, b0, bl0, zero, zlast)
          : deep_scalar_m0(wasm_f64x2_extract_lane(x, 0), wasm_f64x2_extract_lane(y, 0), m0, n + 1, end, b0, bl0, zero, zlast);
        return;
      }
    }
    if (++step == per) {
      ox = x; oy = y; ozr = vZr; ozi = vZi;
      step = 0;
      if (per < 2048) per <<= 1;
    }
  }
  *out0 = -2.0;
  *out1 = -2.0;
}

static __attribute__((noinline)) void deep_pair_m0(
  double x0, double y0, int m0, const double* b0, int bl0,
  double x1, double y1, int m1, const double* b1, int bl1,
  int n, int end, const double* zero, int zlast, double* out0, double* out1
) {
  deep_pair_finish_t(0, x0, y0, 0.0, 0.0, m0, b0, bl0, x1, y1, 0.0, 0.0, m1, b1, bl1, n, end, zero, zlast, out0, out1);
}

static __attribute__((noinline)) void deep_pair_m1(
  double x0, double y0, double dcx0, double dcy0, int m0, const double* b0, int bl0,
  double x1, double y1, double dcx1, double dcy1, int m1, const double* b1, int bl1,
  int n, int end, const double* zero, int zlast, double* out0, double* out1
) {
  deep_pair_finish_t(1, x0, y0, dcx0, dcy0, m0, b0, bl0, x1, y1, dcx1, dcy1, m1, b1, bl1, n, end, zero, zlast, out0, out1);
}

// 4-wide independent-m (2x f64x2) finisher when all 4 pixels are still active after partial rebase.
static inline __attribute__((always_inline)) void deep_quad_divergent_t(
  int mandel,
  double lx[4], double ly[4], const double ldcx[4], const double ldcy[4],
  int lm[4], const double* lb[4], int lbl[4],
  int n, int end, const double* zero, int zlast, double out[4]
) {
  v128_t xA = wasm_f64x2_make(lx[0], lx[1]);
  v128_t yA = wasm_f64x2_make(ly[0], ly[1]);
  v128_t xB = wasm_f64x2_make(lx[2], lx[3]);
  v128_t yB = wasm_f64x2_make(ly[2], ly[3]);
  v128_t dcxA = wasm_f64x2_make(ldcx[0], ldcx[1]);
  v128_t dcyA = wasm_f64x2_make(ldcy[0], ldcy[1]);
  v128_t dcxB = wasm_f64x2_make(ldcx[2], ldcx[3]);
  v128_t dcyB = wasm_f64x2_make(ldcy[2], ldcy[3]);
  const v128_t v256 = wasm_f64x2_splat(256.0);

  v128_t ziA, zrA = load_pair_orbit(lb[0], lm[0], lb[1], lm[1], &ziA);
  v128_t ziB, zrB = load_pair_orbit(lb[2], lm[2], lb[3], lm[3], &ziB);
  v128_t oxA = wasm_f64x2_const(0.0, 0.0), oyA = wasm_f64x2_const(0.0, 0.0);
  v128_t oxB = wasm_f64x2_const(0.0, 0.0), oyB = wasm_f64x2_const(0.0, 0.0);
  v128_t ozrA = wasm_f64x2_splat(1e300), oziA = wasm_f64x2_splat(1e300);
  v128_t ozrB = wasm_f64x2_splat(1e300), oziB = wasm_f64x2_splat(1e300);
  const v128_t vtol = wasm_f64x2_splat(1e-10);
  int per = 16, step = 0;

  for (; n <= end; n++) {
    {
      v128_t pA = wasm_f64x2_add(wasm_f64x2_add(zrA, zrA), xA);
      v128_t qA = wasm_f64x2_add(wasm_f64x2_add(ziA, ziA), yA);
      v128_t nxA = wasm_f64x2_sub(wasm_f64x2_mul(pA, xA), wasm_f64x2_mul(qA, yA));
      v128_t nyA = wasm_f64x2_add(wasm_f64x2_mul(pA, yA), wasm_f64x2_mul(qA, xA));
      if (mandel) { nxA = wasm_f64x2_add(nxA, dcxA); nyA = wasm_f64x2_add(nyA, dcyA); }
      xA = nxA; yA = nyA;
    }
    {
      v128_t pB = wasm_f64x2_add(wasm_f64x2_add(zrB, zrB), xB);
      v128_t qB = wasm_f64x2_add(wasm_f64x2_add(ziB, ziB), yB);
      v128_t nxB = wasm_f64x2_sub(wasm_f64x2_mul(pB, xB), wasm_f64x2_mul(qB, yB));
      v128_t nyB = wasm_f64x2_add(wasm_f64x2_mul(pB, yB), wasm_f64x2_mul(qB, xB));
      if (mandel) { nxB = wasm_f64x2_add(nxB, dcxB); nyB = wasm_f64x2_add(nyB, dcyB); }
      xB = nxB; yB = nyB;
    }

    lm[0]++; lm[1]++; lm[2]++; lm[3]++;
    if (mandel) {
      zrA = load_pair_orbit(zero, lm[0], zero, lm[1], &ziA);
      zrB = load_pair_orbit(zero, lm[2], zero, lm[3], &ziB);
    } else {
      zrA = load_pair_orbit(lb[0], lm[0], lb[1], lm[1], &ziA);
      zrB = load_pair_orbit(lb[2], lm[2], lb[3], lm[3], &ziB);
    }

    v128_t trig;
    {
      v128_t uA = wasm_f64x2_add(zrA, xA), vA = wasm_f64x2_add(ziA, yA);
      v128_t rA = wasm_f64x2_add(wasm_f64x2_mul(uA, uA), wasm_f64x2_mul(vA, vA));
      v128_t dA = wasm_f64x2_add(wasm_f64x2_mul(xA, xA), wasm_f64x2_mul(yA, yA));
      trig = wasm_v128_or(wasm_f64x2_ge(rA, v256), wasm_f64x2_lt(rA, dA));
    }
    {
      v128_t uB = wasm_f64x2_add(zrB, xB), vB = wasm_f64x2_add(ziB, yB);
      v128_t rB = wasm_f64x2_add(wasm_f64x2_mul(uB, uB), wasm_f64x2_mul(vB, vB));
      v128_t dB = wasm_f64x2_add(wasm_f64x2_mul(xB, xB), wasm_f64x2_mul(yB, yB));
      trig = wasm_v128_or(trig, wasm_v128_or(wasm_f64x2_ge(rB, v256), wasm_f64x2_lt(rB, dB)));
    }
    int hitEnd = (lm[0] == lbl[0]) | (lm[1] == lbl[1]) | (lm[2] == lbl[2]) | (lm[3] == lbl[3]);
    if (__builtin_expect(wasm_v128_any_true(trig) | hitEnd, 0)) {
      v128_t uA = wasm_f64x2_add(zrA, xA), vA = wasm_f64x2_add(ziA, yA);
      v128_t uB = wasm_f64x2_add(zrB, xB), vB = wasm_f64x2_add(ziB, yB);
      v128_t rA = wasm_f64x2_add(wasm_f64x2_mul(uA, uA), wasm_f64x2_mul(vA, vA));
      v128_t rB = wasm_f64x2_add(wasm_f64x2_mul(uB, uB), wasm_f64x2_mul(vB, vB));
      v128_t dA = wasm_f64x2_add(wasm_f64x2_mul(xA, xA), wasm_f64x2_mul(yA, yA));
      v128_t dB = wasm_f64x2_add(wasm_f64x2_mul(xB, xB), wasm_f64x2_mul(yB, yB));
      int emA = wasm_i64x2_bitmask(wasm_f64x2_ge(rA, v256));
      int emB = wasm_i64x2_bitmask(wasm_f64x2_ge(rB, v256));
      int rmA = wasm_i64x2_bitmask(wasm_f64x2_lt(rA, dA));
      watch_rebase(rA, dA); watch_rebase(rB, dB);
      int rmB = wasm_i64x2_bitmask(wasm_f64x2_lt(rB, dB));
      if ((emA | emB) == 0) {
        if ((rmA & 1) || lm[0] == lbl[0]) {
          xA = wasm_f64x2_replace_lane(xA, 0, wasm_f64x2_extract_lane(uA, 0));
          yA = wasm_f64x2_replace_lane(yA, 0, wasm_f64x2_extract_lane(vA, 0));
          lm[0] = 0; lb[0] = zero; lbl[0] = zlast;
        }
        if ((rmA & 2) || lm[1] == lbl[1]) {
          xA = wasm_f64x2_replace_lane(xA, 1, wasm_f64x2_extract_lane(uA, 1));
          yA = wasm_f64x2_replace_lane(yA, 1, wasm_f64x2_extract_lane(vA, 1));
          lm[1] = 0; lb[1] = zero; lbl[1] = zlast;
        }
        if ((rmB & 1) || lm[2] == lbl[2]) {
          xB = wasm_f64x2_replace_lane(xB, 0, wasm_f64x2_extract_lane(uB, 0));
          yB = wasm_f64x2_replace_lane(yB, 0, wasm_f64x2_extract_lane(vB, 0));
          lm[2] = 0; lb[2] = zero; lbl[2] = zlast;
        }
        if ((rmB & 2) || lm[3] == lbl[3]) {
          xB = wasm_f64x2_replace_lane(xB, 1, wasm_f64x2_extract_lane(uB, 1));
          yB = wasm_f64x2_replace_lane(yB, 1, wasm_f64x2_extract_lane(vB, 1));
          lm[3] = 0; lb[3] = zero; lbl[3] = zlast;
        }
        zrA = wasm_f64x2_make(lb[0][lm[0] << 1], lb[1][lm[1] << 1]);
        ziA = wasm_f64x2_make(lb[0][(lm[0] << 1) + 1], lb[1][(lm[1] << 1) + 1]);
        zrB = wasm_f64x2_make(lb[2][lm[2] << 1], lb[3][lm[3] << 1]);
        ziB = wasm_f64x2_make(lb[2][(lm[2] << 1) + 1], lb[3][(lm[3] << 1) + 1]);
        continue;
      }
      if (emA == 3 && emB == 3) {
        k_smooth_4(n, rA, rB, out);
        return;
      }
      double rx[4] = { wasm_f64x2_extract_lane(xA, 0), wasm_f64x2_extract_lane(xA, 1), wasm_f64x2_extract_lane(xB, 0), wasm_f64x2_extract_lane(xB, 1) };
      double ry[4] = { wasm_f64x2_extract_lane(yA, 0), wasm_f64x2_extract_lane(yA, 1), wasm_f64x2_extract_lane(yB, 0), wasm_f64x2_extract_lane(yB, 1) };
      double ru[4] = { wasm_f64x2_extract_lane(uA, 0), wasm_f64x2_extract_lane(uA, 1), wasm_f64x2_extract_lane(uB, 0), wasm_f64x2_extract_lane(uB, 1) };
      double rv[4] = { wasm_f64x2_extract_lane(vA, 0), wasm_f64x2_extract_lane(vA, 1), wasm_f64x2_extract_lane(vB, 0), wasm_f64x2_extract_lane(vB, 1) };
      double rr[4] = { wasm_f64x2_extract_lane(rA, 0), wasm_f64x2_extract_lane(rA, 1), wasm_f64x2_extract_lane(rB, 0), wasm_f64x2_extract_lane(rB, 1) };
      int em = emA | (emB << 2);
      int rm = rmA | (rmB << 2);
      int act[4], na = 0;
      for (int i = 0; i < 4; i++) {
        if (em & (1 << i)) {
          out[i] = k_smooth(n, rr[i]);
        } else {
          if ((rm & (1 << i)) || lm[i] == lbl[i]) {
            rx[i] = ru[i]; ry[i] = rv[i];
            lm[i] = 0; lb[i] = zero; lbl[i] = zlast;
          }
          act[na++] = i;
        }
      }
      if (na == 1) {
        int i0 = act[0];
        out[i0] = mandel
          ? deep_scalar_m1(rx[i0], ry[i0], ldcx[i0], ldcy[i0], lm[i0], n + 1, end, lb[i0], lbl[i0], zero, zlast)
          : deep_scalar_m0(rx[i0], ry[i0], lm[i0], n + 1, end, lb[i0], lbl[i0], zero, zlast);
      } else if (na == 2) {
        int i0 = act[0], i1 = act[1];
        if (mandel) deep_pair_m1(rx[i0], ry[i0], ldcx[i0], ldcy[i0], lm[i0], lb[i0], lbl[i0], rx[i1], ry[i1], ldcx[i1], ldcy[i1], lm[i1], lb[i1], lbl[i1], n + 1, end, zero, zlast, &out[i0], &out[i1]);
        else deep_pair_m0(rx[i0], ry[i0], lm[i0], lb[i0], lbl[i0], rx[i1], ry[i1], lm[i1], lb[i1], lbl[i1], n + 1, end, zero, zlast, &out[i0], &out[i1]);
      } else if (na == 3) {
        int i0 = act[0], i1 = act[1], i2 = act[2];
        if (mandel) {
          deep_pair_m1(rx[i0], ry[i0], ldcx[i0], ldcy[i0], lm[i0], lb[i0], lbl[i0], rx[i1], ry[i1], ldcx[i1], ldcy[i1], lm[i1], lb[i1], lbl[i1], n + 1, end, zero, zlast, &out[i0], &out[i1]);
          out[i2] = deep_scalar_m1(rx[i2], ry[i2], ldcx[i2], ldcy[i2], lm[i2], n + 1, end, lb[i2], lbl[i2], zero, zlast);
        } else {
          deep_pair_m0(rx[i0], ry[i0], lm[i0], lb[i0], lbl[i0], rx[i1], ry[i1], lm[i1], lb[i1], lbl[i1], n + 1, end, zero, zlast, &out[i0], &out[i1]);
          out[i2] = deep_scalar_m0(rx[i2], ry[i2], lm[i2], n + 1, end, lb[i2], lbl[i2], zero, zlast);
        }
      }
      return;
    }
    v128_t zeqA = wasm_v128_and(wasm_f64x2_eq(zrA, ozrA), wasm_f64x2_eq(ziA, oziA));
    v128_t zeqB = wasm_v128_and(wasm_f64x2_eq(zrB, ozrB), wasm_f64x2_eq(ziB, oziB));
    if (__builtin_expect(wasm_v128_any_true(wasm_v128_or(zeqA, zeqB)), 0)) {
      v128_t tA = wasm_f64x2_mul(wasm_f64x2_add(wasm_f64x2_abs(xA), wasm_f64x2_abs(yA)), vtol);
      v128_t tB = wasm_f64x2_mul(wasm_f64x2_add(wasm_f64x2_abs(xB), wasm_f64x2_abs(yB)), vtol);
      v128_t hA = wasm_v128_and(zeqA, wasm_v128_and(wasm_f64x2_le(wasm_f64x2_abs(wasm_f64x2_sub(xA, oxA)), tA), wasm_f64x2_le(wasm_f64x2_abs(wasm_f64x2_sub(yA, oyA)), tA)));
      v128_t hB = wasm_v128_and(zeqB, wasm_v128_and(wasm_f64x2_le(wasm_f64x2_abs(wasm_f64x2_sub(xB, oxB)), tB), wasm_f64x2_le(wasm_f64x2_abs(wasm_f64x2_sub(yB, oyB)), tB)));
      int pm = wasm_i64x2_bitmask(hA) | (wasm_i64x2_bitmask(hB) << 2);
      if (__builtin_expect(pm != 0, 0)) {
        if (pm == 15) { out[0] = out[1] = out[2] = out[3] = -1.0; return; }
        double rx[4] = { wasm_f64x2_extract_lane(xA, 0), wasm_f64x2_extract_lane(xA, 1), wasm_f64x2_extract_lane(xB, 0), wasm_f64x2_extract_lane(xB, 1) };
        double ry[4] = { wasm_f64x2_extract_lane(yA, 0), wasm_f64x2_extract_lane(yA, 1), wasm_f64x2_extract_lane(yB, 0), wasm_f64x2_extract_lane(yB, 1) };
        int act[4], na = 0;
        for (int i = 0; i < 4; i++) {
          if (pm & (1 << i)) out[i] = -1.0;
          else act[na++] = i;
        }
        if (na == 1) {
          int i0 = act[0];
          out[i0] = mandel ? deep_scalar_m1(rx[i0], ry[i0], ldcx[i0], ldcy[i0], lm[i0], n + 1, end, lb[i0], lbl[i0], zero, zlast)
                           : deep_scalar_m0(rx[i0], ry[i0], lm[i0], n + 1, end, lb[i0], lbl[i0], zero, zlast);
        } else if (na == 2) {
          int i0 = act[0], i1 = act[1];
          if (mandel) deep_pair_m1(rx[i0], ry[i0], ldcx[i0], ldcy[i0], lm[i0], lb[i0], lbl[i0], rx[i1], ry[i1], ldcx[i1], ldcy[i1], lm[i1], lb[i1], lbl[i1], n + 1, end, zero, zlast, &out[i0], &out[i1]);
          else deep_pair_m0(rx[i0], ry[i0], lm[i0], lb[i0], lbl[i0], rx[i1], ry[i1], lm[i1], lb[i1], lbl[i1], n + 1, end, zero, zlast, &out[i0], &out[i1]);
        } else if (na == 3) {
          int i0 = act[0], i1 = act[1], i2 = act[2];
          if (mandel) {
            deep_pair_m1(rx[i0], ry[i0], ldcx[i0], ldcy[i0], lm[i0], lb[i0], lbl[i0], rx[i1], ry[i1], ldcx[i1], ldcy[i1], lm[i1], lb[i1], lbl[i1], n + 1, end, zero, zlast, &out[i0], &out[i1]);
            out[i2] = deep_scalar_m1(rx[i2], ry[i2], ldcx[i2], ldcy[i2], lm[i2], n + 1, end, lb[i2], lbl[i2], zero, zlast);
          } else {
            deep_pair_m0(rx[i0], ry[i0], lm[i0], lb[i0], lbl[i0], rx[i1], ry[i1], lm[i1], lb[i1], lbl[i1], n + 1, end, zero, zlast, &out[i0], &out[i1]);
            out[i2] = deep_scalar_m0(rx[i2], ry[i2], lm[i2], n + 1, end, lb[i2], lbl[i2], zero, zlast);
          }
        }
        return;
      }
    }
    if (++step == per) {
      oxA = xA; oyA = yA; oxB = xB; oyB = yB;
      ozrA = zrA; oziA = ziA; ozrB = zrB; oziB = ziB;
      step = 0;
      if (per < 2048) per <<= 1;
    }
  }
  out[0] = -2.0; out[1] = -2.0; out[2] = -2.0; out[3] = -2.0;
}

static __attribute__((noinline)) void deep_quad_div_m0(
  double lx[4], double ly[4], int lm[4], const double* lb[4], int lbl[4],
  int n, int end, const double* zero, int zlast, double out[4]
) {
  static const double zeros[4] = { 0.0, 0.0, 0.0, 0.0 };
  deep_quad_divergent_t(0, lx, ly, zeros, zeros, lm, lb, lbl, n, end, zero, zlast, out);
}

static __attribute__((noinline)) void deep_quad_div_m1(
  double lx[4], double ly[4], const double ldcx[4], const double ldcy[4],
  int lm[4], const double* lb[4], int lbl[4],
  int n, int end, const double* zero, int zlast, double out[4]
) {
  deep_quad_divergent_t(1, lx, ly, ldcx, ldcy, lm, lb, lbl, n, end, zero, zlast, out);
}

// 4-wide lockstep finisher starting from state (xA, yA, xB, yB) at iteration m = safeEnd.
static inline __attribute__((always_inline)) void eval_deep_4_from_t(
  int mandel,
  v128_t xA, v128_t yA, v128_t xB, v128_t yB,
  const double dxs[4], double dy,
  int m, int end,
  const double* ref, int ref_last, const double* zero, int zlast,
  double counts[4]
) {
  const double* base = ref;
  int blast = ref_last;
  const v128_t v256 = wasm_f64x2_splat(256.0);
  const v128_t vdy = wasm_f64x2_splat(dy);
  const v128_t vtol = wasm_f64x2_splat(1e-10);
  double szr = base[m << 1], szi = base[(m << 1) + 1];
  double ozr = 1e300, ozi = 1e300;
  v128_t oxA = wasm_f64x2_const(0.0, 0.0), oyA = wasm_f64x2_const(0.0, 0.0);
  v128_t oxB = wasm_f64x2_const(0.0, 0.0), oyB = wasm_f64x2_const(0.0, 0.0);
  int per = 16, step = 0;

  for (int n = m + 1; n <= end; n++) {
    v128_t twoZr = wasm_f64x2_splat(szr + szr);
    v128_t twoZi = wasm_f64x2_splat(szi + szi);
    {
      v128_t pA = wasm_f64x2_add(twoZr, xA), qA = wasm_f64x2_add(twoZi, yA);
      v128_t nxA = wasm_f64x2_sub(wasm_f64x2_mul(pA, xA), wasm_f64x2_mul(qA, yA));
      v128_t nyA = wasm_f64x2_add(wasm_f64x2_mul(pA, yA), wasm_f64x2_mul(qA, xA));
      if (mandel) { nxA = wasm_f64x2_add(nxA, wasm_v128_load(dxs)); nyA = wasm_f64x2_add(nyA, vdy); }
      xA = nxA; yA = nyA;
    }
    {
      v128_t pB = wasm_f64x2_add(twoZr, xB), qB = wasm_f64x2_add(twoZi, yB);
      v128_t nxB = wasm_f64x2_sub(wasm_f64x2_mul(pB, xB), wasm_f64x2_mul(qB, yB));
      v128_t nyB = wasm_f64x2_add(wasm_f64x2_mul(pB, yB), wasm_f64x2_mul(qB, xB));
      if (mandel) { nxB = wasm_f64x2_add(nxB, wasm_v128_load(dxs + 2)); nyB = wasm_f64x2_add(nyB, vdy); }
      xB = nxB; yB = nyB;
    }

    m++;
    szr = base[m << 1]; szi = base[(m << 1) + 1];
    v128_t vZr = wasm_f64x2_splat(szr);
    v128_t vZi = wasm_f64x2_splat(szi);

    v128_t trig;
    {
      v128_t uA = wasm_f64x2_add(vZr, xA), vA = wasm_f64x2_add(vZi, yA);
      v128_t rA = wasm_f64x2_add(wasm_f64x2_mul(uA, uA), wasm_f64x2_mul(vA, vA));
      v128_t dA = wasm_f64x2_add(wasm_f64x2_mul(xA, xA), wasm_f64x2_mul(yA, yA));
      trig = wasm_v128_or(wasm_f64x2_ge(rA, v256), wasm_f64x2_lt(rA, dA));
    }
    {
      v128_t uB = wasm_f64x2_add(vZr, xB), vB = wasm_f64x2_add(vZi, yB);
      v128_t rB = wasm_f64x2_add(wasm_f64x2_mul(uB, uB), wasm_f64x2_mul(vB, vB));
      v128_t dB = wasm_f64x2_add(wasm_f64x2_mul(xB, xB), wasm_f64x2_mul(yB, yB));
      trig = wasm_v128_or(trig, wasm_v128_or(wasm_f64x2_ge(rB, v256), wasm_f64x2_lt(rB, dB)));
    }

    if (__builtin_expect(wasm_v128_any_true(trig) | (m == blast), 0)) {
      v128_t uA = wasm_f64x2_add(vZr, xA), vA = wasm_f64x2_add(vZi, yA);
      v128_t uB = wasm_f64x2_add(vZr, xB), vB = wasm_f64x2_add(vZi, yB);
      v128_t rA = wasm_f64x2_add(wasm_f64x2_mul(uA, uA), wasm_f64x2_mul(vA, vA));
      v128_t rB = wasm_f64x2_add(wasm_f64x2_mul(uB, uB), wasm_f64x2_mul(vB, vB));
      v128_t dA = wasm_f64x2_add(wasm_f64x2_mul(xA, xA), wasm_f64x2_mul(yA, yA));
      v128_t dB = wasm_f64x2_add(wasm_f64x2_mul(xB, xB), wasm_f64x2_mul(yB, yB));
      int emA = wasm_i64x2_bitmask(wasm_f64x2_ge(rA, v256)), emB = wasm_i64x2_bitmask(wasm_f64x2_ge(rB, v256));
      int rmA = wasm_i64x2_bitmask(wasm_f64x2_lt(rA, dA)),   rmB = wasm_i64x2_bitmask(wasm_f64x2_lt(rB, dB));
      watch_rebase(rA, dA); watch_rebase(rB, dB);
      if ((emA | emB) == 0 && (m == blast || (rmA == 3 && rmB == 3))) {
        xA = uA; yA = vA; xB = uB; yB = vB;
        m = 0; base = zero; blast = zlast;
        szr = base[0]; szi = base[1];
        continue;
      }
      if (emA == 3 && emB == 3) {
        k_smooth_4(n, rA, rB, counts);
        return;
      }
      double lx[4] = { wasm_f64x2_extract_lane(xA, 0), wasm_f64x2_extract_lane(xA, 1), wasm_f64x2_extract_lane(xB, 0), wasm_f64x2_extract_lane(xB, 1) };
      double ly[4] = { wasm_f64x2_extract_lane(yA, 0), wasm_f64x2_extract_lane(yA, 1), wasm_f64x2_extract_lane(yB, 0), wasm_f64x2_extract_lane(yB, 1) };
      double lu[4] = { wasm_f64x2_extract_lane(uA, 0), wasm_f64x2_extract_lane(uA, 1), wasm_f64x2_extract_lane(uB, 0), wasm_f64x2_extract_lane(uB, 1) };
      double lv[4] = { wasm_f64x2_extract_lane(vA, 0), wasm_f64x2_extract_lane(vA, 1), wasm_f64x2_extract_lane(vB, 0), wasm_f64x2_extract_lane(vB, 1) };
      double lr[4] = { wasm_f64x2_extract_lane(rA, 0), wasm_f64x2_extract_lane(rA, 1), wasm_f64x2_extract_lane(rB, 0), wasm_f64x2_extract_lane(rB, 1) };
      double ldcy[4] = { dy, dy, dy, dy };
      int lm[4] = { m, m, m, m };
      const double* lb[4] = { base, base, base, base };
      int lbl[4] = { blast, blast, blast, blast };
      int em = emA | (emB << 2);
      int rm = rmA | (rmB << 2);
      int act[4], na = 0;
      for (int i = 0; i < 4; i++) {
        if (em & (1 << i)) {
          counts[i] = k_smooth(n, lr[i]);
        } else {
          if ((rm & (1 << i)) || lm[i] == lbl[i]) {
            lx[i] = lu[i]; ly[i] = lv[i];
            lm[i] = 0; lb[i] = zero; lbl[i] = zlast;
          }
          act[na++] = i;
        }
      }
      if (na == 4) {
        if (mandel) deep_quad_div_m1(lx, ly, dxs, ldcy, lm, lb, lbl, n + 1, end, zero, zlast, counts);
        else deep_quad_div_m0(lx, ly, lm, lb, lbl, n + 1, end, zero, zlast, counts);
      } else if (na == 3) {
        int i0 = act[0], i1 = act[1], i2 = act[2];
        if (mandel) {
          deep_pair_m1(lx[i0], ly[i0], dxs[i0], dy, lm[i0], lb[i0], lbl[i0], lx[i1], ly[i1], dxs[i1], dy, lm[i1], lb[i1], lbl[i1], n + 1, end, zero, zlast, &counts[i0], &counts[i1]);
          counts[i2] = deep_scalar_m1(lx[i2], ly[i2], dxs[i2], dy, lm[i2], n + 1, end, lb[i2], lbl[i2], zero, zlast);
        } else {
          deep_pair_m0(lx[i0], ly[i0], lm[i0], lb[i0], lbl[i0], lx[i1], ly[i1], lm[i1], lb[i1], lbl[i1], n + 1, end, zero, zlast, &counts[i0], &counts[i1]);
          counts[i2] = deep_scalar_m0(lx[i2], ly[i2], lm[i2], n + 1, end, lb[i2], lbl[i2], zero, zlast);
        }
      } else if (na == 2) {
        int i0 = act[0], i1 = act[1];
        if (mandel) deep_pair_m1(lx[i0], ly[i0], dxs[i0], dy, lm[i0], lb[i0], lbl[i0], lx[i1], ly[i1], dxs[i1], dy, lm[i1], lb[i1], lbl[i1], n + 1, end, zero, zlast, &counts[i0], &counts[i1]);
        else deep_pair_m0(lx[i0], ly[i0], lm[i0], lb[i0], lbl[i0], lx[i1], ly[i1], lm[i1], lb[i1], lbl[i1], n + 1, end, zero, zlast, &counts[i0], &counts[i1]);
      } else if (na == 1) {
        int i0 = act[0];
        counts[i0] = mandel
          ? deep_scalar_m1(lx[i0], ly[i0], dxs[i0], dy, lm[i0], n + 1, end, lb[i0], lbl[i0], zero, zlast)
          : deep_scalar_m0(lx[i0], ly[i0], lm[i0], n + 1, end, lb[i0], lbl[i0], zero, zlast);
      }
      return;
    }
    if (__builtin_expect(szr == ozr && szi == ozi, 0)) {
      v128_t tA = wasm_f64x2_mul(wasm_f64x2_add(wasm_f64x2_abs(xA), wasm_f64x2_abs(yA)), vtol);
      v128_t tB = wasm_f64x2_mul(wasm_f64x2_add(wasm_f64x2_abs(xB), wasm_f64x2_abs(yB)), vtol);
      v128_t hA = wasm_v128_and(wasm_f64x2_le(wasm_f64x2_abs(wasm_f64x2_sub(xA, oxA)), tA), wasm_f64x2_le(wasm_f64x2_abs(wasm_f64x2_sub(yA, oyA)), tA));
      v128_t hB = wasm_v128_and(wasm_f64x2_le(wasm_f64x2_abs(wasm_f64x2_sub(xB, oxB)), tB), wasm_f64x2_le(wasm_f64x2_abs(wasm_f64x2_sub(yB, oyB)), tB));
      int pm = wasm_i64x2_bitmask(hA) | (wasm_i64x2_bitmask(hB) << 2);
      if (__builtin_expect(pm != 0, 0)) {
        if (pm == 15) { counts[0] = counts[1] = counts[2] = counts[3] = -1.0; return; }
        double lx[4] = { wasm_f64x2_extract_lane(xA, 0), wasm_f64x2_extract_lane(xA, 1), wasm_f64x2_extract_lane(xB, 0), wasm_f64x2_extract_lane(xB, 1) };
        double ly[4] = { wasm_f64x2_extract_lane(yA, 0), wasm_f64x2_extract_lane(yA, 1), wasm_f64x2_extract_lane(yB, 0), wasm_f64x2_extract_lane(yB, 1) };
        int act[4], na = 0;
        for (int i = 0; i < 4; i++) {
          if (pm & (1 << i)) counts[i] = -1.0;
          else act[na++] = i;
        }
        if (na == 1) {
          int i0 = act[0];
          counts[i0] = mandel ? deep_scalar_m1(lx[i0], ly[i0], dxs[i0], dy, m, n + 1, end, base, blast, zero, zlast)
                              : deep_scalar_m0(lx[i0], ly[i0], m, n + 1, end, base, blast, zero, zlast);
        } else if (na == 2) {
          int i0 = act[0], i1 = act[1];
          if (mandel) deep_pair_m1(lx[i0], ly[i0], dxs[i0], dy, m, base, blast, lx[i1], ly[i1], dxs[i1], dy, m, base, blast, n + 1, end, zero, zlast, &counts[i0], &counts[i1]);
          else deep_pair_m0(lx[i0], ly[i0], m, base, blast, lx[i1], ly[i1], m, base, blast, n + 1, end, zero, zlast, &counts[i0], &counts[i1]);
        } else if (na == 3) {
          int i0 = act[0], i1 = act[1], i2 = act[2];
          if (mandel) {
            deep_pair_m1(lx[i0], ly[i0], dxs[i0], dy, m, base, blast, lx[i1], ly[i1], dxs[i1], dy, m, base, blast, n + 1, end, zero, zlast, &counts[i0], &counts[i1]);
            counts[i2] = deep_scalar_m1(lx[i2], ly[i2], dxs[i2], dy, m, n + 1, end, base, blast, zero, zlast);
          } else {
            deep_pair_m0(lx[i0], ly[i0], m, base, blast, lx[i1], ly[i1], m, base, blast, n + 1, end, zero, zlast, &counts[i0], &counts[i1]);
            counts[i2] = deep_scalar_m0(lx[i2], ly[i2], m, n + 1, end, base, blast, zero, zlast);
          }
        }
        return;
      }
    }
    if (++step == per) {
      oxA = xA; oyA = yA; oxB = xB; oyB = yB; ozr = szr; ozi = szi;
      step = 0;
      if (per < 2048) per <<= 1;
    }
  }
  counts[0] = -2.0; counts[1] = -2.0; counts[2] = -2.0; counts[3] = -2.0;
}

static __attribute__((noinline)) void eval_deep_4_from_m0(
  v128_t xA, v128_t yA, v128_t xB, v128_t yB,
  int m, int end, const double* ref, int ref_last, const double* zero, int zlast,
  double counts[4]
) {
  static const double zeros[4] = { 0.0, 0.0, 0.0, 0.0 };
  eval_deep_4_from_t(0, xA, yA, xB, yB, zeros, 0.0, m, end, ref, ref_last, zero, zlast, counts);
}

static __attribute__((noinline)) void eval_deep_4_from_m1(
  v128_t xA, v128_t yA, v128_t xB, v128_t yB,
  const double dxs[4], double dy,
  int m, int end, const double* ref, int ref_last, const double* zero, int zlast,
  double counts[4]
) {
  eval_deep_4_from_t(1, xA, yA, xB, yB, dxs, dy, m, end, ref, ref_last, zero, zlast, counts);
}

// 8-wide Mandelbrot (mandel=1) with stack-loaded dxs (zero spills!) + two 4-wide finishers.
// Beyond the linear prefix the quadratic terms matter well before the
// escape/rebase tests can fire. Expand in t = (dx + i dy) / radius, |t| <= 1.
enum { DEGREE = 6 };
typedef struct {
  double re[DEGREE], im[DEGREE], scale;
} Series;

static int extend_series(Series* s, int start, int safe, const double* ref,
                         double a, double b, double radius, double error, int mandel) {
  s->scale = 0;
  if (safe - start < 24 || !(radius > 0)) return start;
  double re[DEGREE] = {a*radius}, im[DEGREE] = {b*radius};
  for (; start < safe; start++) {
    double u = ref[2*start], v = ref[2*start+1];
    double mag[DEGREE], total = 0, tail = 0;
    for (int i = 0; i < DEGREE; i++) {
      mag[i] = k_sqrt(re[i]*re[i] + im[i]*im[i]);
      total += mag[i];
    }
    // Bound the discarded products of degree > DEGREE, plus amplification
    // of the previous error by squaring Z + P + error.
    for (int i = 0; i < DEGREE; i++)
      for (int j = DEGREE-1-i; j < DEGREE; j++) tail += mag[i]*mag[j];
    double next_error = (2*(k_sqrt(u*u+v*v) + total) + error)*error + tail;
    double nr = 2*(u*re[0]-v*im[0]) + (mandel ? radius : 0);
    double ni = 2*(v*re[0]+u*im[0]);
    if (!(next_error <= 1e-8 * k_sqrt(nr*nr+ni*ni))) break;
    for (int i = DEGREE-1; i > 0; i--) {
      double x = 2*(u*re[i]-v*im[i]), y = 2*(u*im[i]+v*re[i]);
      for (int j = 0; j < i; j++) {
        int k = i-1-j;
        x += re[j]*re[k] - im[j]*im[k];
        y += 2*re[j]*im[k];
      }
      re[i] = x; im[i] = y;
    }
    re[0] = nr; im[0] = ni; error = next_error;
  }
  for (int i = 0; i < DEGREE; i++) {
    s->re[i] = re[i]; s->im[i] = im[i];
  }
  s->scale = 1 / radius;
  return start;
}

static inline void series_point(const Series* s, double dx, double dy, double* x, double* y) {
  double u = dx*s->scale, v = dy*s->scale, a = s->re[DEGREE-1], b = s->im[DEGREE-1];
  for (int i = DEGREE-2; i >= 0; i--) {
    double na = a*u - b*v + s->re[i];
    b = a*v + b*u + s->im[i]; a = na;
  }
  *x = a*u - b*v; *y = a*v + b*u;
}

static inline void series_pair(const Series* s, v128_t dx, v128_t dy, v128_t* x, v128_t* y) {
  v128_t u = wasm_f64x2_mul(dx, wasm_f64x2_splat(s->scale));
  v128_t v = wasm_f64x2_mul(dy, wasm_f64x2_splat(s->scale));
  v128_t a = wasm_f64x2_splat(s->re[DEGREE-1]), b = wasm_f64x2_splat(s->im[DEGREE-1]);
  for (int i = DEGREE-2; i >= 0; i--) {
    v128_t na = wasm_f64x2_sub(wasm_f64x2_mul(a,u), wasm_f64x2_mul(b,v));
    b = wasm_f64x2_add(wasm_f64x2_add(wasm_f64x2_mul(a,v), wasm_f64x2_mul(b,u)), wasm_f64x2_splat(s->im[i]));
    a = wasm_f64x2_add(na, wasm_f64x2_splat(s->re[i]));
  }
  *x = wasm_f64x2_sub(wasm_f64x2_mul(a,u), wasm_f64x2_mul(b,v));
  *y = wasm_f64x2_add(wasm_f64x2_mul(a,v), wasm_f64x2_mul(b,u));
}

static __attribute__((noinline)) void eval_deep_8_m1(
  const double dxs[8], double dy,
  int start, int safe_end, int end, double a, double b, const Series* series,
  const double* ref, int ref_last, const double* zero, int zlast,
  double counts[8]
) {
  if (__builtin_expect(start == ref_last, 0)) {
    for (int i = 0; i < 8; i++) {
      double dx = dxs[i];
      double x = a * dx - b * dy, y = a * dy + b * dx;
      double u = ref[start << 1] + x, v = ref[(start << 1) + 1] + y;
      double r = u * u + v * v;
      if (r >= 256.0) counts[i] = k_smooth(start, r);
      else counts[i] = deep_scalar_m1(u, v, dx, dy, 0, start + 1, end, zero, zlast, zero, zlast);
    }
    return;
  }

  v128_t vdy = wasm_f64x2_splat(dy);
  v128_t va = wasm_f64x2_splat(a), vb = wasm_f64x2_splat(b);
  v128_t vbdy = wasm_f64x2_mul(vb, vdy), vady = wasm_f64x2_mul(va, vdy);

  v128_t dx0 = wasm_v128_load(dxs + 0);
  v128_t xA = wasm_f64x2_sub(wasm_f64x2_mul(va, dx0), vbdy);
  v128_t yA = wasm_f64x2_add(vady, wasm_f64x2_mul(vb, dx0));
  v128_t dx2 = wasm_v128_load(dxs + 2);
  v128_t xB = wasm_f64x2_sub(wasm_f64x2_mul(va, dx2), vbdy);
  v128_t yB = wasm_f64x2_add(vady, wasm_f64x2_mul(vb, dx2));
  v128_t dx4 = wasm_v128_load(dxs + 4);
  v128_t xC = wasm_f64x2_sub(wasm_f64x2_mul(va, dx4), vbdy);
  v128_t yC = wasm_f64x2_add(vady, wasm_f64x2_mul(vb, dx4));
  v128_t dx6 = wasm_v128_load(dxs + 6);
  v128_t xD = wasm_f64x2_sub(wasm_f64x2_mul(va, dx6), vbdy);
  v128_t yD = wasm_f64x2_add(vady, wasm_f64x2_mul(vb, dx6));

  if (series->scale) {
    series_pair(series, wasm_v128_load(dxs), vdy, &xA, &yA);
    series_pair(series, wasm_v128_load(dxs+2), vdy, &xB, &yB);
    series_pair(series, wasm_v128_load(dxs+4), vdy, &xC, &yC);
    series_pair(series, wasm_v128_load(dxs+6), vdy, &xD, &yD);
  }
  for (int m = start; m < safe_end; m++) {
    double zr = ref[m << 1], zi = ref[(m << 1) + 1];
    v128_t twoZr = wasm_f64x2_splat(zr + zr);
    v128_t twoZi = wasm_f64x2_splat(zi + zi);
    {
      v128_t p = wasm_f64x2_add(twoZr, xA), q = wasm_f64x2_add(twoZi, yA);
      v128_t nx = wasm_f64x2_add(wasm_f64x2_sub(wasm_f64x2_mul(p, xA), wasm_f64x2_mul(q, yA)), wasm_v128_load(dxs + 0));
      yA = wasm_f64x2_add(wasm_f64x2_add(wasm_f64x2_mul(p, yA), wasm_f64x2_mul(q, xA)), vdy); xA = nx;
    }
    {
      v128_t p = wasm_f64x2_add(twoZr, xB), q = wasm_f64x2_add(twoZi, yB);
      v128_t nx = wasm_f64x2_add(wasm_f64x2_sub(wasm_f64x2_mul(p, xB), wasm_f64x2_mul(q, yB)), wasm_v128_load(dxs + 2));
      yB = wasm_f64x2_add(wasm_f64x2_add(wasm_f64x2_mul(p, yB), wasm_f64x2_mul(q, xB)), vdy); xB = nx;
    }
    {
      v128_t p = wasm_f64x2_add(twoZr, xC), q = wasm_f64x2_add(twoZi, yC);
      v128_t nx = wasm_f64x2_add(wasm_f64x2_sub(wasm_f64x2_mul(p, xC), wasm_f64x2_mul(q, yC)), wasm_v128_load(dxs + 4));
      yC = wasm_f64x2_add(wasm_f64x2_add(wasm_f64x2_mul(p, yC), wasm_f64x2_mul(q, xC)), vdy); xC = nx;
    }
    {
      v128_t p = wasm_f64x2_add(twoZr, xD), q = wasm_f64x2_add(twoZi, yD);
      v128_t nx = wasm_f64x2_add(wasm_f64x2_sub(wasm_f64x2_mul(p, xD), wasm_f64x2_mul(q, yD)), wasm_v128_load(dxs + 6));
      yD = wasm_f64x2_add(wasm_f64x2_add(wasm_f64x2_mul(p, yD), wasm_f64x2_mul(q, xD)), vdy); xD = nx;
    }
  }

  eval_deep_4_from_m1(xA, yA, xB, yB, dxs, dy, safe_end, end, ref, ref_last, zero, zlast, counts);
  eval_deep_4_from_m1(xC, yC, xD, yD, dxs + 4, dy, safe_end, end, ref, ref_last, zero, zlast, counts + 4);
}

// 8-wide Julia/Dendrite (mandel=0, no dx/dy regs -> zero spills!) branchless safe prefix + two 4-wide finishers.
static __attribute__((noinline)) void eval_deep_8_m0(
  const double dxs[8], double dy,
  int start, int safe_end, int end, double a, double b, const Series* series,
  const double* ref, int ref_last, const double* zero, int zlast,
  double counts[8]
) {
  if (__builtin_expect(start == ref_last, 0)) {
    for (int i = 0; i < 8; i++) {
      double dx = dxs[i];
      double x = a * dx - b * dy, y = a * dy + b * dx;
      double u = ref[start << 1] + x, v = ref[(start << 1) + 1] + y;
      double r = u * u + v * v;
      if (r >= 256.0) counts[i] = k_smooth(start, r);
      else counts[i] = deep_scalar_m0(u, v, 0, start + 1, end, zero, zlast, zero, zlast);
    }
    return;
  }

  v128_t vdy = wasm_f64x2_splat(dy);
  v128_t va = wasm_f64x2_splat(a), vb = wasm_f64x2_splat(b);
  v128_t vbdy = wasm_f64x2_mul(vb, vdy), vady = wasm_f64x2_mul(va, vdy);

  v128_t dxA = wasm_f64x2_make(dxs[0], dxs[1]);
  v128_t xA = wasm_f64x2_sub(wasm_f64x2_mul(va, dxA), vbdy);
  v128_t yA = wasm_f64x2_add(vady, wasm_f64x2_mul(vb, dxA));
  v128_t dxB = wasm_f64x2_make(dxs[2], dxs[3]);
  v128_t xB = wasm_f64x2_sub(wasm_f64x2_mul(va, dxB), vbdy);
  v128_t yB = wasm_f64x2_add(vady, wasm_f64x2_mul(vb, dxB));
  v128_t dxC = wasm_f64x2_make(dxs[4], dxs[5]);
  v128_t xC = wasm_f64x2_sub(wasm_f64x2_mul(va, dxC), vbdy);
  v128_t yC = wasm_f64x2_add(vady, wasm_f64x2_mul(vb, dxC));
  v128_t dxD = wasm_f64x2_make(dxs[6], dxs[7]);
  v128_t xD = wasm_f64x2_sub(wasm_f64x2_mul(va, dxD), vbdy);
  v128_t yD = wasm_f64x2_add(vady, wasm_f64x2_mul(vb, dxD));

  if (series->scale) {
    series_pair(series, wasm_v128_load(dxs), vdy, &xA, &yA);
    series_pair(series, wasm_v128_load(dxs+2), vdy, &xB, &yB);
    series_pair(series, wasm_v128_load(dxs+4), vdy, &xC, &yC);
    series_pair(series, wasm_v128_load(dxs+6), vdy, &xD, &yD);
  }
  for (int m = start; m < safe_end; m++) {
    double zr = ref[m << 1], zi = ref[(m << 1) + 1];
    v128_t twoZr = wasm_f64x2_splat(zr + zr);
    v128_t twoZi = wasm_f64x2_splat(zi + zi);
    {
      v128_t p = wasm_f64x2_add(twoZr, xA), q = wasm_f64x2_add(twoZi, yA);
      v128_t nx = wasm_f64x2_sub(wasm_f64x2_mul(p, xA), wasm_f64x2_mul(q, yA));
      yA = wasm_f64x2_add(wasm_f64x2_mul(p, yA), wasm_f64x2_mul(q, xA)); xA = nx;
    }
    {
      v128_t p = wasm_f64x2_add(twoZr, xB), q = wasm_f64x2_add(twoZi, yB);
      v128_t nx = wasm_f64x2_sub(wasm_f64x2_mul(p, xB), wasm_f64x2_mul(q, yB));
      yB = wasm_f64x2_add(wasm_f64x2_mul(p, yB), wasm_f64x2_mul(q, xB)); xB = nx;
    }
    {
      v128_t p = wasm_f64x2_add(twoZr, xC), q = wasm_f64x2_add(twoZi, yC);
      v128_t nx = wasm_f64x2_sub(wasm_f64x2_mul(p, xC), wasm_f64x2_mul(q, yC));
      yC = wasm_f64x2_add(wasm_f64x2_mul(p, yC), wasm_f64x2_mul(q, xC)); xC = nx;
    }
    {
      v128_t p = wasm_f64x2_add(twoZr, xD), q = wasm_f64x2_add(twoZi, yD);
      v128_t nx = wasm_f64x2_sub(wasm_f64x2_mul(p, xD), wasm_f64x2_mul(q, yD));
      yD = wasm_f64x2_add(wasm_f64x2_mul(p, yD), wasm_f64x2_mul(q, xD)); xD = nx;
    }
  }

  eval_deep_4_from_m0(xA, yA, xB, yB, safe_end, end, ref, ref_last, zero, zlast, counts);
  eval_deep_4_from_m0(xC, yC, xD, yD, safe_end, end, ref, ref_last, zero, zlast, counts + 4);
}

// ---------- Deep Folded Perturbation (kind = 3 Burning Ship, kind = 4 Tricorn) ----------

static inline __attribute__((always_inline)) double deep_folded_scalar_finish_t(
  int is_tricorn, double x, double y, double dx, double dy,
  int m, int n, int end, const double* ref, int ref_last
) {
  double u = ref[m << 1], v = ref[(m << 1) + 1];
  double ox = 0.0, oy = 0.0, ou = 1e300, ov = 1e300;
  int per = 16, step = 0;
  for (; n <= end; n++) {
    double nx = (u + u + x) * x - (v + v + y) * y + dx;
    double d = 2.0 * (u * y + v * x + x * y);
    double diff;
    if (is_tricorn) {
      diff = -d;
    } else {
      double p = 2.0 * u * v;
      if (p == 0.0) diff = k_fabs(d);
      else if (p > 0.0) diff = (p + d >= 0.0) ? d : (-2.0 * p - d);
      else              diff = (p + d <= 0.0) ? -d : (2.0 * p + d);
    }
    x = nx; y = diff + dy; m++;
    u = ref[m << 1]; v = ref[(m << 1) + 1];
    double a = u + x, b = v + y, r = a * a + b * b;
    if (r >= 256.0) return k_smooth(n, r);
    if (r < x * x + y * y || m == ref_last) {
      cancelled |= r < 1e-20 * (x*x + y*y);
      x = a; y = b; m = 0;
      u = ref[0]; v = ref[1];
    }
    if (__builtin_expect(u == ou && v == ov, 0)) {
      double tol = (k_fabs(x) + k_fabs(y)) * 1e-10;
      if (k_fabs(x - ox) <= tol && k_fabs(y - oy) <= tol) return -1.0;
    }
    if (++step == per) {
      ox = x; oy = y; ou = u; ov = v;
      step = 0;
      if (per < 2048) per <<= 1;
    }
  }
  return -2.0;
}

static __attribute__((noinline)) double deep_folded_scalar_ship(
  double x, double y, double dx, double dy, int m, int n, int end, const double* ref, int ref_last
) {
  return deep_folded_scalar_finish_t(0, x, y, dx, dy, m, n, end, ref, ref_last);
}

static __attribute__((noinline)) double deep_folded_scalar_tricorn(
  double x, double y, double dx, double dy, int m, int n, int end, const double* ref, int ref_last
) {
  return deep_folded_scalar_finish_t(1, x, y, dx, dy, m, n, end, ref, ref_last);
}

static inline __attribute__((always_inline)) void deep_folded_pair_finish_t(
  int is_tricorn,
  double x0, double y0, double dx0, double dy0, int m0,
  double x1, double y1, double dx1, double dy1, int m1,
  int n, int end, const double* ref, int ref_last,
  double* out0, double* out1
) {
  v128_t x = wasm_f64x2_make(x0, x1);
  v128_t y = wasm_f64x2_make(y0, y1);
  v128_t vdx = wasm_f64x2_make(dx0, dx1);
  v128_t vdy = wasm_f64x2_make(dy0, dy1);
  const v128_t v256 = wasm_f64x2_splat(256.0);
  const v128_t vzero = wasm_f64x2_const(0.0, 0.0);
  const v128_t vtwo = wasm_f64x2_splat(2.0);

  v128_t vu = wasm_f64x2_make(ref[m0 << 1], ref[m1 << 1]);
  v128_t vv = wasm_f64x2_make(ref[(m0 << 1) + 1], ref[(m1 << 1) + 1]);
  v128_t ox = wasm_f64x2_const(0.0, 0.0), oy = wasm_f64x2_const(0.0, 0.0);
  v128_t ou = wasm_f64x2_splat(1e300), ov = wasm_f64x2_splat(1e300);
  const v128_t vtol = wasm_f64x2_splat(1e-10);
  int per = 16, step = 0;

  for (; n <= end; n++) {
    v128_t nx = wasm_f64x2_add(
      wasm_f64x2_sub(
        wasm_f64x2_mul(wasm_f64x2_add(wasm_f64x2_add(vu, vu), x), x),
        wasm_f64x2_mul(wasm_f64x2_add(wasm_f64x2_add(vv, vv), y), y)
      ), vdx);
    v128_t d = wasm_f64x2_mul(vtwo, wasm_f64x2_add(wasm_f64x2_add(wasm_f64x2_mul(vu, y), wasm_f64x2_mul(vv, x)), wasm_f64x2_mul(x, y)));
    v128_t ny;
    if (is_tricorn) {
      ny = wasm_f64x2_sub(vdy, d);
    } else {
      v128_t p = wasm_f64x2_mul(vtwo, wasm_f64x2_mul(vu, vv));
      v128_t pd = wasm_f64x2_add(p, d);
      v128_t two_p = wasm_f64x2_add(p, p);
      v128_t p_ge0 = wasm_f64x2_ge(p, vzero);
      v128_t pos_res = wasm_v128_bitselect(d, wasm_f64x2_sub(wasm_f64x2_neg(two_p), d), wasm_f64x2_ge(pd, vzero));
      v128_t neg_res = wasm_v128_bitselect(wasm_f64x2_neg(d), wasm_f64x2_add(two_p, d), wasm_f64x2_le(pd, vzero));
      ny = wasm_f64x2_add(wasm_v128_bitselect(pos_res, neg_res, p_ge0), vdy);
    }
    x = nx; y = ny;
    m0++; m1++;
    vu = wasm_f64x2_make(ref[m0 << 1], ref[m1 << 1]);
    vv = wasm_f64x2_make(ref[(m0 << 1) + 1], ref[(m1 << 1) + 1]);
    v128_t a = wasm_f64x2_add(vu, x), b = wasm_f64x2_add(vv, y);
    v128_t r = wasm_f64x2_add(wasm_f64x2_mul(a, a), wasm_f64x2_mul(b, b));
    v128_t dz2 = wasm_f64x2_add(wasm_f64x2_mul(x, x), wasm_f64x2_mul(y, y));

    v128_t esc = wasm_f64x2_ge(r, v256);
    v128_t reb = wasm_f64x2_lt(r, dz2);
    if (__builtin_expect(wasm_v128_any_true(wasm_v128_or(esc, reb)) | (m0 == ref_last) | (m1 == ref_last), 0)) {
      int em = wasm_i64x2_bitmask(esc);
      int rm = wasm_i64x2_bitmask(reb);
      watch_rebase(r, dz2);
      if (em == 3) {
        v128_t sm = k_smooth_2(n, r);
        *out0 = wasm_f64x2_extract_lane(sm, 0);
        *out1 = wasm_f64x2_extract_lane(sm, 1);
        return;
      }
      if (em == 1) {
        *out0 = k_smooth(n, wasm_f64x2_extract_lane(r, 0));
        double sx1 = wasm_f64x2_extract_lane(x, 1), sy1 = wasm_f64x2_extract_lane(y, 1);
        if ((rm & 2) || m1 == ref_last) {
          sx1 = wasm_f64x2_extract_lane(a, 1); sy1 = wasm_f64x2_extract_lane(b, 1); m1 = 0;
        }
        *out1 = is_tricorn
          ? deep_folded_scalar_tricorn(sx1, sy1, dx1, dy1, m1, n + 1, end, ref, ref_last)
          : deep_folded_scalar_ship(sx1, sy1, dx1, dy1, m1, n + 1, end, ref, ref_last);
        return;
      }
      if (em == 2) {
        *out1 = k_smooth(n, wasm_f64x2_extract_lane(r, 1));
        double sx0 = wasm_f64x2_extract_lane(x, 0), sy0 = wasm_f64x2_extract_lane(y, 0);
        if ((rm & 1) || m0 == ref_last) {
          sx0 = wasm_f64x2_extract_lane(a, 0); sy0 = wasm_f64x2_extract_lane(b, 0); m0 = 0;
        }
        *out0 = is_tricorn
          ? deep_folded_scalar_tricorn(sx0, sy0, dx0, dy0, m0, n + 1, end, ref, ref_last)
          : deep_folded_scalar_ship(sx0, sy0, dx0, dy0, m0, n + 1, end, ref, ref_last);
        return;
      }
      if ((rm & 1) || m0 == ref_last) {
        x = wasm_f64x2_replace_lane(x, 0, wasm_f64x2_extract_lane(a, 0));
        y = wasm_f64x2_replace_lane(y, 0, wasm_f64x2_extract_lane(b, 0));
        m0 = 0;
      }
      if ((rm & 2) || m1 == ref_last) {
        x = wasm_f64x2_replace_lane(x, 1, wasm_f64x2_extract_lane(a, 1));
        y = wasm_f64x2_replace_lane(y, 1, wasm_f64x2_extract_lane(b, 1));
        m1 = 0;
      }
      vu = wasm_f64x2_make(ref[m0 << 1], ref[m1 << 1]);
      vv = wasm_f64x2_make(ref[(m0 << 1) + 1], ref[(m1 << 1) + 1]);
    }
    v128_t zeq = wasm_v128_and(wasm_f64x2_eq(vu, ou), wasm_f64x2_eq(vv, ov));
    if (__builtin_expect(wasm_v128_any_true(zeq), 0)) {
      v128_t tol = wasm_f64x2_mul(wasm_f64x2_add(wasm_f64x2_abs(x), wasm_f64x2_abs(y)), vtol);
      v128_t hit = wasm_v128_and(zeq, wasm_v128_and(
        wasm_f64x2_le(wasm_f64x2_abs(wasm_f64x2_sub(x, ox)), tol),
        wasm_f64x2_le(wasm_f64x2_abs(wasm_f64x2_sub(y, oy)), tol)
      ));
      if (__builtin_expect(wasm_v128_any_true(hit), 0)) {
        int pm = wasm_i64x2_bitmask(hit);
        if (pm == 3) { *out0 = -1.0; *out1 = -1.0; return; }
        if (pm == 1) {
          *out0 = -1.0;
          *out1 = is_tricorn
            ? deep_folded_scalar_tricorn(wasm_f64x2_extract_lane(x, 1), wasm_f64x2_extract_lane(y, 1), dx1, dy1, m1, n + 1, end, ref, ref_last)
            : deep_folded_scalar_ship(wasm_f64x2_extract_lane(x, 1), wasm_f64x2_extract_lane(y, 1), dx1, dy1, m1, n + 1, end, ref, ref_last);
          return;
        }
        *out1 = -1.0;
        *out0 = is_tricorn
          ? deep_folded_scalar_tricorn(wasm_f64x2_extract_lane(x, 0), wasm_f64x2_extract_lane(y, 0), dx0, dy0, m0, n + 1, end, ref, ref_last)
          : deep_folded_scalar_ship(wasm_f64x2_extract_lane(x, 0), wasm_f64x2_extract_lane(y, 0), dx0, dy0, m0, n + 1, end, ref, ref_last);
        return;
      }
    }
    if (++step == per) {
      ox = x; oy = y; ou = vu; ov = vv;
      step = 0;
      if (per < 2048) per <<= 1;
    }
  }
  *out0 = -2.0; *out1 = -2.0;
}

static __attribute__((noinline)) void deep_folded_pair_ship(
  double x0, double y0, double dx0, double dy0, int m0,
  double x1, double y1, double dx1, double dy1, int m1,
  int n, int end, const double* ref, int ref_last, double* out0, double* out1
) {
  deep_folded_pair_finish_t(0, x0, y0, dx0, dy0, m0, x1, y1, dx1, dy1, m1, n, end, ref, ref_last, out0, out1);
}

static __attribute__((noinline)) void deep_folded_pair_tricorn(
  double x0, double y0, double dx0, double dy0, int m0,
  double x1, double y1, double dx1, double dy1, int m1,
  int n, int end, const double* ref, int ref_last, double* out0, double* out1
) {
  deep_folded_pair_finish_t(1, x0, y0, dx0, dy0, m0, x1, y1, dx1, dy1, m1, n, end, ref, ref_last, out0, out1);
}

static inline __attribute__((always_inline)) void eval_deep_folded_4_from_t(
  int is_tricorn,
  v128_t xA, v128_t yA, v128_t xB, v128_t yB,
  const double dxs[4], double dy,
  int m, int end, const double* ref, int ref_last, double counts[4]
) {
  const v128_t v256 = wasm_f64x2_splat(256.0);
  const v128_t vzero = wasm_f64x2_const(0.0, 0.0);
  const v128_t vtwo = wasm_f64x2_splat(2.0);
  const v128_t vdy = wasm_f64x2_splat(dy);
  const v128_t vtol = wasm_f64x2_splat(1e-10);
  double su = ref[m << 1], sv = ref[(m << 1) + 1];
  double ou = 1e300, ov = 1e300;
  v128_t oxA = wasm_f64x2_const(0.0, 0.0), oyA = wasm_f64x2_const(0.0, 0.0);
  v128_t oxB = wasm_f64x2_const(0.0, 0.0), oyB = wasm_f64x2_const(0.0, 0.0);
  int per = 16, step = 0;

  for (int n = m + 1; n <= end; n++) {
    v128_t vu = wasm_f64x2_splat(su), vv = wasm_f64x2_splat(sv);
    v128_t twoU = wasm_f64x2_splat(su + su), twoV = wasm_f64x2_splat(sv + sv);

    v128_t nxA = wasm_f64x2_add(wasm_f64x2_sub(wasm_f64x2_mul(wasm_f64x2_add(twoU, xA), xA), wasm_f64x2_mul(wasm_f64x2_add(twoV, yA), yA)), wasm_v128_load(dxs));
    v128_t dA = wasm_f64x2_mul(vtwo, wasm_f64x2_add(wasm_f64x2_add(wasm_f64x2_mul(vu, yA), wasm_f64x2_mul(vv, xA)), wasm_f64x2_mul(xA, yA)));
    v128_t nxB = wasm_f64x2_add(wasm_f64x2_sub(wasm_f64x2_mul(wasm_f64x2_add(twoU, xB), xB), wasm_f64x2_mul(wasm_f64x2_add(twoV, yB), yB)), wasm_v128_load(dxs + 2));
    v128_t dB = wasm_f64x2_mul(vtwo, wasm_f64x2_add(wasm_f64x2_add(wasm_f64x2_mul(vu, yB), wasm_f64x2_mul(vv, xB)), wasm_f64x2_mul(xB, yB)));

    if (is_tricorn) {
      yA = wasm_f64x2_sub(vdy, dA);
      yB = wasm_f64x2_sub(vdy, dB);
    } else {
      double p = 2.0 * su * sv;
      if (p == 0.0) {
        yA = wasm_f64x2_add(wasm_f64x2_abs(dA), vdy);
        yB = wasm_f64x2_add(wasm_f64x2_abs(dB), vdy);
      } else if (p > 0.0) {
        v128_t vp = wasm_f64x2_splat(p), neg2p = wasm_f64x2_splat(-2.0 * p);
        yA = wasm_f64x2_add(wasm_v128_bitselect(dA, wasm_f64x2_sub(neg2p, dA), wasm_f64x2_ge(wasm_f64x2_add(vp, dA), vzero)), vdy);
        yB = wasm_f64x2_add(wasm_v128_bitselect(dB, wasm_f64x2_sub(neg2p, dB), wasm_f64x2_ge(wasm_f64x2_add(vp, dB), vzero)), vdy);
      } else {
        v128_t vp = wasm_f64x2_splat(p), pos2p = wasm_f64x2_splat(2.0 * p);
        yA = wasm_f64x2_add(wasm_v128_bitselect(wasm_f64x2_neg(dA), wasm_f64x2_add(pos2p, dA), wasm_f64x2_le(wasm_f64x2_add(vp, dA), vzero)), vdy);
        yB = wasm_f64x2_add(wasm_v128_bitselect(wasm_f64x2_neg(dB), wasm_f64x2_add(pos2p, dB), wasm_f64x2_le(wasm_f64x2_add(vp, dB), vzero)), vdy);
      }
    }
    xA = nxA; xB = nxB;

    m++;
    su = ref[m << 1]; sv = ref[(m << 1) + 1];
    vu = wasm_f64x2_splat(su); vv = wasm_f64x2_splat(sv);

    v128_t trig;
    {
      v128_t aA = wasm_f64x2_add(vu, xA), bA = wasm_f64x2_add(vv, yA);
      v128_t rA = wasm_f64x2_add(wasm_f64x2_mul(aA, aA), wasm_f64x2_mul(bA, bA));
      v128_t dzA = wasm_f64x2_add(wasm_f64x2_mul(xA, xA), wasm_f64x2_mul(yA, yA));
      trig = wasm_v128_or(wasm_f64x2_ge(rA, v256), wasm_f64x2_lt(rA, dzA));
    }
    {
      v128_t aB = wasm_f64x2_add(vu, xB), bB = wasm_f64x2_add(vv, yB);
      v128_t rB = wasm_f64x2_add(wasm_f64x2_mul(aB, aB), wasm_f64x2_mul(bB, bB));
      v128_t dzB = wasm_f64x2_add(wasm_f64x2_mul(xB, xB), wasm_f64x2_mul(yB, yB));
      trig = wasm_v128_or(trig, wasm_v128_or(wasm_f64x2_ge(rB, v256), wasm_f64x2_lt(rB, dzB)));
    }
    if (__builtin_expect(wasm_v128_any_true(trig) | (m == ref_last), 0)) {
      v128_t aA = wasm_f64x2_add(vu, xA), bA = wasm_f64x2_add(vv, yA);
      v128_t aB = wasm_f64x2_add(vu, xB), bB = wasm_f64x2_add(vv, yB);
      v128_t rA = wasm_f64x2_add(wasm_f64x2_mul(aA, aA), wasm_f64x2_mul(bA, bA));
      v128_t rB = wasm_f64x2_add(wasm_f64x2_mul(aB, aB), wasm_f64x2_mul(bB, bB));
      v128_t dzA = wasm_f64x2_add(wasm_f64x2_mul(xA, xA), wasm_f64x2_mul(yA, yA));
      v128_t dzB = wasm_f64x2_add(wasm_f64x2_mul(xB, xB), wasm_f64x2_mul(yB, yB));
      int emA = wasm_i64x2_bitmask(wasm_f64x2_ge(rA, v256)), emB = wasm_i64x2_bitmask(wasm_f64x2_ge(rB, v256));
      int rmA = wasm_i64x2_bitmask(wasm_f64x2_lt(rA, dzA)),  rmB = wasm_i64x2_bitmask(wasm_f64x2_lt(rB, dzB));
      watch_rebase(rA, dzA); watch_rebase(rB, dzB);
      if ((emA | emB) == 0 && (m == ref_last || (rmA == 3 && rmB == 3))) {
        xA = aA; yA = bA; xB = aB; yB = bB;
        m = 0; su = ref[0]; sv = ref[1];
        continue;
      }
      if (emA == 3 && emB == 3) {
        k_smooth_4(n, rA, rB, counts);
        return;
      }
      double lx[4] = { wasm_f64x2_extract_lane(xA, 0), wasm_f64x2_extract_lane(xA, 1), wasm_f64x2_extract_lane(xB, 0), wasm_f64x2_extract_lane(xB, 1) };
      double ly[4] = { wasm_f64x2_extract_lane(yA, 0), wasm_f64x2_extract_lane(yA, 1), wasm_f64x2_extract_lane(yB, 0), wasm_f64x2_extract_lane(yB, 1) };
      double la[4] = { wasm_f64x2_extract_lane(aA, 0), wasm_f64x2_extract_lane(aA, 1), wasm_f64x2_extract_lane(aB, 0), wasm_f64x2_extract_lane(aB, 1) };
      double lb[4] = { wasm_f64x2_extract_lane(bA, 0), wasm_f64x2_extract_lane(bA, 1), wasm_f64x2_extract_lane(bB, 0), wasm_f64x2_extract_lane(bB, 1) };
      double lr[4] = { wasm_f64x2_extract_lane(rA, 0), wasm_f64x2_extract_lane(rA, 1), wasm_f64x2_extract_lane(rB, 0), wasm_f64x2_extract_lane(rB, 1) };
      int lm[4] = { m, m, m, m };
      int em = emA | (emB << 2);
      int rm = rmA | (rmB << 2);
      int act[4], na = 0;
      for (int i = 0; i < 4; i++) {
        if (em & (1 << i)) {
          counts[i] = k_smooth(n, lr[i]);
        } else {
          if ((rm & (1 << i)) || lm[i] == ref_last) {
            lx[i] = la[i]; ly[i] = lb[i]; lm[i] = 0;
          }
          act[na++] = i;
        }
      }
      if (na == 4) {
        if (is_tricorn) {
          deep_folded_pair_tricorn(lx[0], ly[0], dxs[0], dy, lm[0], lx[1], ly[1], dxs[1], dy, lm[1], n + 1, end, ref, ref_last, &counts[0], &counts[1]);
          deep_folded_pair_tricorn(lx[2], ly[2], dxs[2], dy, lm[2], lx[3], ly[3], dxs[3], dy, lm[3], n + 1, end, ref, ref_last, &counts[2], &counts[3]);
        } else {
          deep_folded_pair_ship(lx[0], ly[0], dxs[0], dy, lm[0], lx[1], ly[1], dxs[1], dy, lm[1], n + 1, end, ref, ref_last, &counts[0], &counts[1]);
          deep_folded_pair_ship(lx[2], ly[2], dxs[2], dy, lm[2], lx[3], ly[3], dxs[3], dy, lm[3], n + 1, end, ref, ref_last, &counts[2], &counts[3]);
        }
      } else if (na == 3) {
        int i0 = act[0], i1 = act[1], i2 = act[2];
        if (is_tricorn) {
          deep_folded_pair_tricorn(lx[i0], ly[i0], dxs[i0], dy, lm[i0], lx[i1], ly[i1], dxs[i1], dy, lm[i1], n + 1, end, ref, ref_last, &counts[i0], &counts[i1]);
          counts[i2] = deep_folded_scalar_tricorn(lx[i2], ly[i2], dxs[i2], dy, lm[i2], n + 1, end, ref, ref_last);
        } else {
          deep_folded_pair_ship(lx[i0], ly[i0], dxs[i0], dy, lm[i0], lx[i1], ly[i1], dxs[i1], dy, lm[i1], n + 1, end, ref, ref_last, &counts[i0], &counts[i1]);
          counts[i2] = deep_folded_scalar_ship(lx[i2], ly[i2], dxs[i2], dy, lm[i2], n + 1, end, ref, ref_last);
        }
      } else if (na == 2) {
        int i0 = act[0], i1 = act[1];
        if (is_tricorn) deep_folded_pair_tricorn(lx[i0], ly[i0], dxs[i0], dy, lm[i0], lx[i1], ly[i1], dxs[i1], dy, lm[i1], n + 1, end, ref, ref_last, &counts[i0], &counts[i1]);
        else deep_folded_pair_ship(lx[i0], ly[i0], dxs[i0], dy, lm[i0], lx[i1], ly[i1], dxs[i1], dy, lm[i1], n + 1, end, ref, ref_last, &counts[i0], &counts[i1]);
      } else if (na == 1) {
        int i0 = act[0];
        counts[i0] = is_tricorn
          ? deep_folded_scalar_tricorn(lx[i0], ly[i0], dxs[i0], dy, lm[i0], n + 1, end, ref, ref_last)
          : deep_folded_scalar_ship(lx[i0], ly[i0], dxs[i0], dy, lm[i0], n + 1, end, ref, ref_last);
      }
      return;
    }
    if (__builtin_expect(su == ou && sv == ov, 0)) {
      v128_t tA = wasm_f64x2_mul(wasm_f64x2_add(wasm_f64x2_abs(xA), wasm_f64x2_abs(yA)), vtol);
      v128_t tB = wasm_f64x2_mul(wasm_f64x2_add(wasm_f64x2_abs(xB), wasm_f64x2_abs(yB)), vtol);
      v128_t hA = wasm_v128_and(wasm_f64x2_le(wasm_f64x2_abs(wasm_f64x2_sub(xA, oxA)), tA), wasm_f64x2_le(wasm_f64x2_abs(wasm_f64x2_sub(yA, oyA)), tA));
      v128_t hB = wasm_v128_and(wasm_f64x2_le(wasm_f64x2_abs(wasm_f64x2_sub(xB, oxB)), tB), wasm_f64x2_le(wasm_f64x2_abs(wasm_f64x2_sub(yB, oyB)), tB));
      int pm = wasm_i64x2_bitmask(hA) | (wasm_i64x2_bitmask(hB) << 2);
      if (__builtin_expect(pm != 0, 0)) {
        if (pm == 15) { counts[0] = counts[1] = counts[2] = counts[3] = -1.0; return; }
        double lx[4] = { wasm_f64x2_extract_lane(xA, 0), wasm_f64x2_extract_lane(xA, 1), wasm_f64x2_extract_lane(xB, 0), wasm_f64x2_extract_lane(xB, 1) };
        double ly[4] = { wasm_f64x2_extract_lane(yA, 0), wasm_f64x2_extract_lane(yA, 1), wasm_f64x2_extract_lane(yB, 0), wasm_f64x2_extract_lane(yB, 1) };
        int act[4], na = 0;
        for (int i = 0; i < 4; i++) {
          if (pm & (1 << i)) counts[i] = -1.0;
          else act[na++] = i;
        }
        if (na == 1) {
          int i0 = act[0];
          counts[i0] = is_tricorn ? deep_folded_scalar_tricorn(lx[i0], ly[i0], dxs[i0], dy, m, n + 1, end, ref, ref_last)
                                  : deep_folded_scalar_ship(lx[i0], ly[i0], dxs[i0], dy, m, n + 1, end, ref, ref_last);
        } else if (na == 2) {
          int i0 = act[0], i1 = act[1];
          if (is_tricorn) deep_folded_pair_tricorn(lx[i0], ly[i0], dxs[i0], dy, m, lx[i1], ly[i1], dxs[i1], dy, m, n + 1, end, ref, ref_last, &counts[i0], &counts[i1]);
          else deep_folded_pair_ship(lx[i0], ly[i0], dxs[i0], dy, m, lx[i1], ly[i1], dxs[i1], dy, m, n + 1, end, ref, ref_last, &counts[i0], &counts[i1]);
        } else if (na == 3) {
          int i0 = act[0], i1 = act[1], i2 = act[2];
          if (is_tricorn) {
            deep_folded_pair_tricorn(lx[i0], ly[i0], dxs[i0], dy, m, lx[i1], ly[i1], dxs[i1], dy, m, n + 1, end, ref, ref_last, &counts[i0], &counts[i1]);
            counts[i2] = deep_folded_scalar_tricorn(lx[i2], ly[i2], dxs[i2], dy, m, n + 1, end, ref, ref_last);
          } else {
            deep_folded_pair_ship(lx[i0], ly[i0], dxs[i0], dy, m, lx[i1], ly[i1], dxs[i1], dy, m, n + 1, end, ref, ref_last, &counts[i0], &counts[i1]);
            counts[i2] = deep_folded_scalar_ship(lx[i2], ly[i2], dxs[i2], dy, m, n + 1, end, ref, ref_last);
          }
        }
        return;
      }
    }
    if (++step == per) {
      oxA = xA; oyA = yA; oxB = xB; oyB = yB; ou = su; ov = sv;
      step = 0;
      if (per < 2048) per <<= 1;
    }
  }
  counts[0] = -2.0; counts[1] = -2.0; counts[2] = -2.0; counts[3] = -2.0;
}

static __attribute__((noinline)) void eval_deep_folded_4_from_ship(
  v128_t xA, v128_t yA, v128_t xB, v128_t yB, const double dxs[4], double dy,
  int m, int end, const double* ref, int ref_last, double counts[4]
) {
  eval_deep_folded_4_from_t(0, xA, yA, xB, yB, dxs, dy, m, end, ref, ref_last, counts);
}

static __attribute__((noinline)) void eval_deep_folded_4_from_tricorn(
  v128_t xA, v128_t yA, v128_t xB, v128_t yB, const double dxs[4], double dy,
  int m, int end, const double* ref, int ref_last, double counts[4]
) {
  eval_deep_folded_4_from_t(1, xA, yA, xB, yB, dxs, dy, m, end, ref, ref_last, counts);
}

// 8-wide stack-loaded branchless safe prefix + two 4-wide finishers for folded maps.
static inline __attribute__((always_inline)) void eval_deep_folded_8_t(
  int is_tricorn,
  const double dxs[8], double dy,
  int start, int safe_end, int end,
  double x0_base, double xx, double y0_base, double yx,
  const double* ref, int ref_last, double counts[8]
) {
  if (__builtin_expect(ref_last == 1, 0)) {
    for (int i = 0; i < 8; i++) {
      double dx = dxs[i];
      double x = x0_base + xx * dx, y = y0_base + yx * dx;
      double u = ref[2] + x, v = ref[3] + y, r = u * u + v * v;
      if (r >= 256.0) counts[i] = k_smooth(1, r);
      else counts[i] = is_tricorn
        ? deep_folded_scalar_tricorn(u, v, dx, dy, 0, start + 1, end, ref, ref_last)
        : deep_folded_scalar_ship(u, v, dx, dy, 0, start + 1, end, ref, ref_last);
    }
    return;
  }

  v128_t vdy = wasm_f64x2_splat(dy);
  v128_t vx0 = wasm_f64x2_splat(x0_base), vxx = wasm_f64x2_splat(xx);
  v128_t vy0 = wasm_f64x2_splat(y0_base), vyx = wasm_f64x2_splat(yx);
  v128_t dx0 = wasm_v128_load(dxs + 0);
  v128_t xA = wasm_f64x2_add(vx0, wasm_f64x2_mul(vxx, dx0)), yA = wasm_f64x2_add(vy0, wasm_f64x2_mul(vyx, dx0));
  v128_t dx2 = wasm_v128_load(dxs + 2);
  v128_t xB = wasm_f64x2_add(vx0, wasm_f64x2_mul(vxx, dx2)), yB = wasm_f64x2_add(vy0, wasm_f64x2_mul(vyx, dx2));
  v128_t dx4 = wasm_v128_load(dxs + 4);
  v128_t xC = wasm_f64x2_add(vx0, wasm_f64x2_mul(vxx, dx4)), yC = wasm_f64x2_add(vy0, wasm_f64x2_mul(vyx, dx4));
  v128_t dx6 = wasm_v128_load(dxs + 6);
  v128_t xD = wasm_f64x2_add(vx0, wasm_f64x2_mul(vxx, dx6)), yD = wasm_f64x2_add(vy0, wasm_f64x2_mul(vyx, dx6));

  const v128_t vtwo = wasm_f64x2_splat(2.0);
  const v128_t vzero = wasm_f64x2_const(0.0, 0.0);

  for (int m = start; m < safe_end; m++) {
    double su = ref[m << 1], sv = ref[(m << 1) + 1];
    v128_t vu = wasm_f64x2_splat(su), vv = wasm_f64x2_splat(sv);
    v128_t twoU = wasm_f64x2_splat(su + su), twoV = wasm_f64x2_splat(sv + sv);
    double p = is_tricorn ? 0.0 : (2.0 * su * sv);

    #define FOLD_SAFE_PAIR(X, Y, DX_OFF) do { \
      v128_t nx = wasm_f64x2_add(wasm_f64x2_sub(wasm_f64x2_mul(wasm_f64x2_add(twoU, X), X), wasm_f64x2_mul(wasm_f64x2_add(twoV, Y), Y)), wasm_v128_load(dxs + (DX_OFF))); \
      v128_t d = wasm_f64x2_mul(vtwo, wasm_f64x2_add(wasm_f64x2_add(wasm_f64x2_mul(vu, Y), wasm_f64x2_mul(vv, X)), wasm_f64x2_mul(X, Y))); \
      if (is_tricorn) { \
        Y = wasm_f64x2_sub(vdy, d); \
      } else if (p == 0.0) { \
        Y = wasm_f64x2_add(wasm_f64x2_abs(d), vdy); \
      } else if (p > 0.0) { \
        v128_t vp = wasm_f64x2_splat(p), neg2p = wasm_f64x2_splat(-2.0 * p); \
        Y = wasm_f64x2_add(wasm_v128_bitselect(d, wasm_f64x2_sub(neg2p, d), wasm_f64x2_ge(wasm_f64x2_add(vp, d), vzero)), vdy); \
      } else { \
        v128_t vp = wasm_f64x2_splat(p), pos2p = wasm_f64x2_splat(2.0 * p); \
        Y = wasm_f64x2_add(wasm_v128_bitselect(wasm_f64x2_neg(d), wasm_f64x2_add(pos2p, d), wasm_f64x2_le(wasm_f64x2_add(vp, d), vzero)), vdy); \
      } \
      X = nx; \
    } while (0)

    FOLD_SAFE_PAIR(xA, yA, 0);
    FOLD_SAFE_PAIR(xB, yB, 2);
    FOLD_SAFE_PAIR(xC, yC, 4);
    FOLD_SAFE_PAIR(xD, yD, 6);
    #undef FOLD_SAFE_PAIR
  }

  if (is_tricorn) {
    eval_deep_folded_4_from_tricorn(xA, yA, xB, yB, dxs, dy, safe_end, end, ref, ref_last, counts);
    eval_deep_folded_4_from_tricorn(xC, yC, xD, yD, dxs + 4, dy, safe_end, end, ref, ref_last, counts + 4);
  } else {
    eval_deep_folded_4_from_ship(xA, yA, xB, yB, dxs, dy, safe_end, end, ref, ref_last, counts);
    eval_deep_folded_4_from_ship(xC, yC, xD, yD, dxs + 4, dy, safe_end, end, ref, ref_last, counts + 4);
  }
}

static __attribute__((noinline)) void eval_deep_folded_8_ship(
  const double dxs[8], double dy, int start, int safe_end, int end,
  double x0_base, double xx, double y0_base, double yx,
  const double* ref, int ref_last, double counts[8]
) {
  eval_deep_folded_8_t(0, dxs, dy, start, safe_end, end, x0_base, xx, y0_base, yx, ref, ref_last, counts);
}

static __attribute__((noinline)) void eval_deep_folded_8_tricorn(
  const double dxs[8], double dy, int start, int safe_end, int end,
  double x0_base, double xx, double y0_base, double yx,
  const double* ref, int ref_last, double counts[8]
) {
  eval_deep_folded_8_t(1, dxs, dy, start, safe_end, end, x0_base, xx, y0_base, yx, ref, ref_last, counts);
}

typedef struct {
  int start;
  int safe_end;
  int stopped_by_fold;
  double a, b;
  Series series;
  double xx, xy, yx, yy, err;
} DeepSetup;

static void deep_setup_folded(
  int kind, double radius, int end, const double* ref, int ref_last, DeepSetup* s
) {
  int gStart = 1;
  double gxx = 1.0, gxy = 0.0, gyx = 0.0, gyy = 1.0, gErr = 0.0;
  int stopped_by_fold = 0;
  while (gStart < ref_last - 1 && gStart < end) {
    double u = ref[gStart << 1], v = ref[(gStart << 1) + 1];
    double z = k_hypot2(u, v);
    double delta = k_hypot4(gxx, gxy, gyx, gyy) * radius + gErr;
    if (delta > z * 1e-11 || z + delta >= 16.0) break;
    double au = k_fabs(u), av = k_fabs(v);
    if (kind == 3 && delta >= (au < av ? au : av)) { stopped_by_fold = 1; break; }
    double sign = (kind == 4 || u * v < 0.0) ? -1.0 : 1.0;
    double a = 2.0 * (u * gxx - v * gyx) + 1.0;
    double b = 2.0 * (u * gxy - v * gyy);
    double c = 2.0 * sign * (v * gxx + u * gyx);
    double d = 2.0 * sign * (v * gxy + u * gyy) + 1.0;
    gErr = 2.0 * z * gErr + delta * delta;
    if (gErr > 1e-9 * k_hypot4(a, b, c, d) * radius) break;
    gxx = a; gxy = b; gyx = c; gyy = d;
    gStart++;
  }

  int gSafeEnd = gStart;
  if (!stopped_by_fold && gStart < ref_last && ref_last > 1) {
    double D = k_hypot4(gxx, gxy, gyx, gyy) * radius + gErr;
    while (gSafeEnd < ref_last - 1 && gSafeEnd < end) {
      double u = ref[gSafeEnd << 1], v = ref[(gSafeEnd << 1) + 1];
      double z = k_hypot2(u, v);
      double nD = (2.0 * z + D) * D + radius;
      double nu = ref[(gSafeEnd + 1) << 1], nv = ref[((gSafeEnd + 1) << 1) + 1];
      double nz = k_hypot2(nu, nv);
      if (!(nz + nD < 15.999 && 2.0 * nD < nz * 0.999)) break;
      D = nD;
      gSafeEnd++;
    }
  }
  s->start = gStart;
  s->safe_end = gSafeEnd;
  s->stopped_by_fold = stopped_by_fold;
  s->xx = gxx; s->xy = gxy; s->yx = gyx; s->yy = gyy; s->err = gErr;
}

static void deep_row_refine_folded(
  const DeepSetup* gs, double dy, double dxMax, int end, const double* ref, int ref_last,
  int* out_start, int* out_safe_end,
  double* out_x0, double* out_xx, double* out_y0, double* out_yx
) {
  int start = gs->start, safe_end = gs->safe_end;
  double x0_base = gs->xy * dy, xx = gs->xx, y0_base = gs->yy * dy, yx = gs->yx;
  if (gs->stopped_by_fold && ref_last > 1) {
    double err = gs->err;
    while (start < ref_last - 1 && start < end) {
      double u = ref[start << 1], v = ref[(start << 1) + 1];
      double z = k_hypot2(u, v);
      double rx = k_fabs(xx) * dxMax + err;
      double r_y = k_fabs(yx) * dxMax + err;
      double delta = k_hypot2(k_fabs(x0_base) + rx, k_fabs(y0_base) + r_y);
      if (delta > z * 1e-11 || z + delta >= 16.0) break;
      double p = 2.0 * u * v;
      double u0 = u + x0_base, v0 = v + y0_base;
      int uPos = (u0 - rx > 0.0), uNeg = (u0 + rx < 0.0);
      int vPos = (v0 - r_y > 0.0), vNeg = (v0 + r_y < 0.0);
      int vZero = (v == 0.0 && y0_base == 0.0 && r_y == 0.0);
      if (!(uPos || uNeg)) break;
      if (!(vPos || vNeg || vZero)) break;
      double sign, yOff;
      if (vZero) {
        sign = 1.0; yOff = 0.0;
      } else {
        int uvPos = (uPos && vPos) || (uNeg && vNeg);
        if (p >= 0.0) {
          if (uvPos) { sign = 1.0; yOff = 0.0; }
          else       { sign = -1.0; yOff = -2.0 * p; }
        } else {
          if (!uvPos) { sign = -1.0; yOff = 0.0; }
          else        { sign = 1.0; yOff = 2.0 * p; }
        }
      }
      double nx0 = 2.0 * (u * x0_base - v * y0_base);
      double nxx = 2.0 * (u * xx - v * yx) + 1.0;
      double ny0 = 2.0 * sign * (v * x0_base + u * y0_base) + yOff + dy;
      double nyx = 2.0 * sign * (v * xx + u * yx);
      double nerr = 2.0 * z * err + delta * delta;
      double sc1 = k_hypot2(nxx, nyx) * dxMax;
      double sc2 = k_hypot2(nx0, ny0);
      double sc = sc1 > sc2 ? sc1 : sc2;
      if (nerr > 1e-9 * sc) break;
      x0_base = nx0; xx = nxx; y0_base = ny0; yx = nyx; err = nerr;
      start++;
    }
    double rx0 = k_fabs(xx) * dxMax + err, ry0 = k_fabs(yx) * dxMax + err;
    double D = k_hypot2(k_fabs(x0_base) + rx0, k_fabs(y0_base) + ry0);
    double dcMax = k_hypot2(dxMax, dy);
    safe_end = start;
    while (safe_end < ref_last - 1 && safe_end < end) {
      double u = ref[safe_end << 1], v = ref[(safe_end << 1) + 1];
      double z = k_hypot2(u, v);
      double nD = (2.0 * z + D) * D + dcMax;
      double nu = ref[(safe_end + 1) << 1], nv = ref[((safe_end + 1) << 1) + 1];
      double nz = k_hypot2(nu, nv);
      if (!(nz + nD < 15.999 && 2.0 * nD < nz * 0.999)) break;
      D = nD;
      safe_end++;
    }
  }
  *out_start = start; *out_safe_end = safe_end;
  *out_x0 = x0_base; *out_xx = xx; *out_y0 = y0_base; *out_yx = yx;
}

static void deep_setup_complex(
  int mandel, double radius, int end, const double* ref, int ref_last, DeepSetup* s
) {
  int start = mandel ? 1 : 0;
  double a = 1.0, b = 0.0, error = 0.0;
  while (start < ref_last - 1 && start < end) {
    double u = ref[start << 1], v = ref[(start << 1) + 1];
    double z = k_hypot2(u, v);
    double delta = k_hypot2(a, b) * radius + error;
    if (z + delta >= 16.0 || delta > z * 1e-11) break;
    double next = 2.0 * (u * a - v * b) + (mandel ? 1.0 : 0.0);
    double imag = 2.0 * (u * b + v * a);
    double bound = 2.0 * z * error + delta * delta;
    if (bound > 1e-9 * k_hypot2(next, imag) * radius) break;
    a = next; b = imag; error = bound;
    start++;
  }

  int safe_end = start;
  if (start < ref_last) {
    double D = k_hypot2(a, b) * radius + error;
    double dcMax = mandel ? radius : 0.0;
    while (safe_end < ref_last - 1 && safe_end < end) {
      double u = ref[safe_end << 1], v = ref[(safe_end << 1) + 1];
      double z = k_hypot2(u, v);
      double nD = (2.0 * z + D) * D + dcMax;
      double nu = ref[(safe_end + 1) << 1], nv = ref[((safe_end + 1) << 1) + 1];
      double nz = k_hypot2(nu, nv);
      if (!(nz + nD < 15.999 && 2.0 * nD < nz * 0.999)) break;
      D = nD;
      safe_end++;
    }
  }
  s->start = extend_series(&s->series, start, safe_end, ref, a, b, radius, error, mandel);
  s->safe_end = safe_end;
  s->a = a; s->b = b;
}

// When the reference returns very close to zero, rebasing makes the same
// interval useful many times. The linear part of a step maps dz to A dz + B dc.
// Matrices also cover reflection in the Ship and Tricorn maps.
typedef struct { double xx, xy, yx, yy; } Matrix;
typedef struct {
  Matrix a, b;
  double radius, growth, offset;
  int steps;
} LinearBlock;
typedef struct {
  LinearBlock level[12];
  int count, period;
} ReturnMap;

static inline Matrix compose(Matrix x, Matrix y) {
  return (Matrix){x.xx*y.xx + x.xy*y.yx, x.xx*y.xy + x.xy*y.yy,
                  x.yx*y.xx + x.yy*y.yx, x.yx*y.xy + x.yy*y.yy};
}

// growth*r + offset bounds the true output for |dz| <= r, |dc| <= viewport radius.
// At a leaf the discarded term has norm |dz|^2 <= 1e-11 |Z| |dz|. Its effect
// on a later step is bounded by multiplying by 2*(|Z| + radius) at that step.
// Pull the right block's input disk back through the left output bound.
static LinearBlock join_blocks(LinearBlock left, LinearBlock right) {
  double r = (right.radius - left.offset) / left.growth;
  Matrix b = compose(right.a, left.b);
  b.xx += right.b.xx; b.xy += right.b.xy;
  b.yx += right.b.yx; b.yy += right.b.yy;
  return (LinearBlock){compose(right.a, left.a), b, r < left.radius ? r : left.radius,
    right.growth * left.growth, right.growth * left.offset + right.offset, left.steps + right.steps};
}

static void build_returns(ReturnMap* map, int kind, const double* ref, int last, double radius) {
  map->count = 0;
  if (radius > 1e-11 || last < 16) return;
  int parameter = kind == 0 || kind >= 3;
  int period = 1;
  // A short reference is safe here: at the return, squaring the reference
  // contributes much less than one pixel to the next perturbation.
  for (; period < last && period <= 2048; period++) {
    double x = ref[2*period], y = ref[2*period+1];
    if (x*x + y*y < radius*1e-14) break;
  }
  if (period < 16 || period >= last || period > 2048) return;
  map->period = period;
  int start = parameter ? 1 : 0;
  LinearBlock stack[12];
  for (int m = start; m < period; m++) {
    double x = ref[2*m], y = ref[2*m+1], z = k_sqrt(x*x + y*y);
    double r = z * 1e-11;
    if (kind == 3) {
      if (r >= k_fabs(x)) r = .99 * k_fabs(x);
      if (r >= k_fabs(y)) r = .99 * k_fabs(y);
    }
    if (!(r > 0 && z + r < 15.99)) break;
    double sign = kind == 4 || (kind == 3 && x*y < 0) ? -2 : 2;
    LinearBlock b = {{2*x,-2*y,sign*y,sign*x}, {parameter,0,0,parameter},
                     r, 2*z+r, parameter ? radius : 0, 1};
    int length = m + 1 - start, level = 0;
    while ((length >> level & 1) == 0) {
      b = join_blocks(stack[level], b);
      level++;
    }
    stack[level] = b;
    if (length < 8 || (length != b.steps && m+1 != period)) continue;
    for (int j = level+1; length >> j; j++) if (length >> j & 1) b = join_blocks(stack[j], b);
    if (!(b.radius > radius)) break;
    map->level[map->count++] = b;
  }
}

// Select per lane. A single escaping member of a SIMD group must not force
// neighbours that remain close to the critical orbit to iterate one by one.
static double eval_returns(const ReturnMap* map, int kind, double dx, double dy, int end,
                           const double* ref, int last, const double* zero, int zlast) {
  int parameter = kind == 0 || kind >= 3;
  int n = parameter;
  double x = dx, y = dy, ox = x, oy = y;
  int step = 0, power = 1;
  for (;;) {
    double r2 = x*x + y*y;
    int m = parameter;
    for (int j = map->count; j; j--) {
      const LinearBlock* block = &map->level[j-1];
      if (r2 >= block->radius * block->radius || n + block->steps > end) continue;
      Matrix a = block->a, b = block->b;
      double nx = a.xx*x + a.xy*y + (b.xx*dx + b.xy*dy);
      y = a.yx*x + a.yy*y + (b.yx*dx + b.yy*dy);
      x = nx; n += block->steps; m += block->steps;
      break;
    }
    if (m != map->period || !parameter) {
      if (kind == 3) return deep_folded_scalar_ship(x,y,dx,dy,m,n+1,end,ref,last);
      if (kind == 4) return deep_folded_scalar_tricorn(x,y,dx,dy,m,n+1,end,ref,last);
      if (parameter) return deep_scalar_m1(x,y,dx,dy,m,n+1,end,ref,last,zero,zlast);
      return deep_scalar_m0(x,y,m,n+1,end,ref,last,zero,zlast);
    }
    double u = ref[2*m] + x, v = ref[2*m+1] + y;
    if (u*u + v*v >= 256) return k_smooth(n, u*u + v*v);
    if (++n > end) return -2;
    // Exact nonlinear step after rebasing to Z[0] = 0.
    x = u*u - v*v + dx;
    double p = 2*u*v;
    y = (kind == 3 ? k_fabs(p) : kind == 4 ? -p : p) + dy;
    double tol = (k_fabs(x)+k_fabs(y))*1e-12;
    if (k_fabs(x-ox) <= tol && k_fabs(y-oy) <= tol) return -1;
    if (++step == power) {
      ox = x; oy = y; step = 0;
      if (power < 2048) power *= 2;
    }
  }
}

static inline double clamp_limit_count(double c, double dlim) {
  return (c < 0.0 || c > dlim) ? -1.0 : c;
}

// Dynamic chunks of a frame share the same immutable reference and view.
static ReturnMap returns;
static DeepSetup setup;
static void prepare_view(int kind, const double* ref, int last, int end, double radius) {
  static const double* old_ref;
  static int old_kind, old_last, old_end;
  static double old_radius;
  if (reuse_setup && old_ref == ref && old_kind == kind && old_last == last &&
      old_end == end && old_radius == radius) return;
  old_ref = ref; old_kind = kind; old_last = last; old_end = end; old_radius = radius;
  build_returns(&returns, kind, ref, last, radius);
  if (kind >= 3) deep_setup_folded(kind, radius, end, ref, last, &setup);
  else deep_setup_complex(kind == 0, radius, end, ref, last, &setup);
  reuse_setup = 1;
}

static inline double checked_count(double count, int kind, double dx, double dy, int end) {
  if (!cancelled || !retry_orbit) return count;
  cancelled = 0;
  return retry_count(kind, dx, dy, end);
}

static void render_deep_escape_impl(
  uint8_t* pxs, double* ring, int w, double full_hh, double unit, double radius,
  int kind, int limit, int end,
  const double* ref, int ref_last, const double* zero, int zlast,
  const float* pal, double wave,
  const uint32_t* band_desc, int num_bands
) {
  ensure_shade_tables();
  cancelled = 0;
  double hw = (double)w * 0.5;
  double dlim = (double)limit;

  prepare_view(kind, ref, ref_last, end, radius);
  if (kind >= 3) {

    double dxMax = hw * unit;
    uint8_t* out = pxs;
    for (int bi = 0; bi < num_bands; bi++) {
      int y0 = (int)band_desc[bi * 2 + 0];
      int rows = (int)band_desc[bi * 2 + 1];
      // Count one extra row at each internal edge so slopes are independent of strip scheduling.
      int first = y0 > 0 ? -1 : 0, bottom = y0 + rows == (int)(2 * full_hh);
      for (int ry = first; ry < rows + !bottom; ry++) {
        double dy = ((double)(y0 + ry) - full_hh) * unit;
        int start, safe_end;
        double x0_base, xx, y0_base, yx;
        deep_row_refine_folded(&setup, dy, dxMax, end, ref, ref_last, &start, &safe_end, &x0_base, &xx, &y0_base, &yx);

        double* dst_row = ring + ((ry + 3) % 3) * w;
        int x = 0;
        if (retry_orbit && near_real_axis(kind, dy)) {
          for (; x < w; x++)
            dst_row[x] = clamp_limit_count(retry_count(kind, (x-hw)*unit, dy, end), dlim);
        }
        if (returns.count) {
          for (; x < w; x++) {
            double dx = ((double)x - hw) * unit;
            double c = eval_returns(&returns, kind, dx, dy, end, ref, ref_last, zero, zlast);
            dst_row[x] = clamp_limit_count(checked_count(c, kind, dx, dy, end), dlim);
          }
        }
        for (; x + 7 < w; x += 8) {
          double dxs[8] = {
            ((double)x - hw) * unit, ((double)(x + 1) - hw) * unit,
            ((double)(x + 2) - hw) * unit, ((double)(x + 3) - hw) * unit,
            ((double)(x + 4) - hw) * unit, ((double)(x + 5) - hw) * unit,
            ((double)(x + 6) - hw) * unit, ((double)(x + 7) - hw) * unit
          };
          double counts[8];
          if (kind == 4) eval_deep_folded_8_tricorn(dxs, dy, start, safe_end, end, x0_base, xx, y0_base, yx, ref, ref_last, counts);
          else           eval_deep_folded_8_ship(dxs, dy, start, safe_end, end, x0_base, xx, y0_base, yx, ref, ref_last, counts);
          if (__builtin_expect(cancelled, 0) && retry_orbit) {
            for (int j = 0; j < 8; j++) counts[j] = retry_count(kind, dxs[j], dy, end);
            cancelled = 0;
          }
          for (int j = 0; j < 8; j++) dst_row[x + j] = clamp_limit_count(counts[j], dlim);
        }
        for (; x < w; x++) {
          double dx = ((double)x - hw) * unit;
          double lx = x0_base + xx * dx, ly = y0_base + yx * dx;
          double cnt;
          if (ref_last == 1) {
            double u = ref[2] + lx, v = ref[3] + ly, r = u * u + v * v;
            cnt = (r >= 256.0) ? k_smooth(1, r)
              : (kind == 4 ? deep_folded_scalar_tricorn(u, v, dx, dy, 0, start + 1, end, ref, ref_last)
                           : deep_folded_scalar_ship(u, v, dx, dy, 0, start + 1, end, ref, ref_last));
          } else {
            cnt = (kind == 4 ? deep_folded_scalar_tricorn(lx, ly, dx, dy, start, start + 1, end, ref, ref_last)
                             : deep_folded_scalar_ship(lx, ly, dx, dy, start, start + 1, end, ref, ref_last));
          }
          dst_row[x] = clamp_limit_count(checked_count(cnt, kind, dx, dy, end), dlim);
        }
        if (retry_orbit && k_fabs(centre_x) <= radius && (kind == 0 || kind >= 3)) {
          int col = (int)k_rint(hw - centre_x/unit);
          double dx = (col-hw)*unit;
          if (col >= 0 && col < w && near_imag_axis(kind, dx))
            dst_row[col] = clamp_limit_count(retry_count(kind, dx, dy, end), dlim);
        }
        if (ry > 0) {
          const double* prev = ry > first + 1 ? (ring + ((ry + 1) % 3) * w) : (const double*)0;
          const double* cur = ring + ((ry - 1) % 3) * w;
          shade_row_const_wave(out + (((ry - 1) * w) << 2), cur, prev, dst_row, w, y0 + ry - 1, pal, wave);
        }
      }
      if (bottom && rows > 0) {
        int last = rows - 1;
        const double* prev = last > first ? (ring + ((last + 2) % 3) * w) : (const double*)0;
        const double* cur = ring + (last % 3) * w;
        shade_row_const_wave(out + ((last * w) << 2), cur, prev, (const double*)0, w, y0 + last, pal, wave);
      }
      out += (rows * w) << 2;
    }
    return;
  }

  // kind = 0, 1, 2
  int mandel = (kind == 0);
  int start = setup.start, safe_end = setup.safe_end;
  double a = setup.a, b = setup.b;

  uint8_t* out = pxs;
  for (int bi = 0; bi < num_bands; bi++) {
    int y0 = (int)band_desc[bi * 2 + 0];
    int rows = (int)band_desc[bi * 2 + 1];
    // Count one extra row at each internal edge so slopes are independent of strip scheduling.
    int first = y0 > 0 ? -1 : 0, bottom = y0 + rows == (int)(2 * full_hh);
    for (int ry = first; ry < rows + !bottom; ry++) {
      double dy = ((double)(y0 + ry) - full_hh) * unit;
      double* dst_row = ring + ((ry + 3) % 3) * w;
      int x = 0;
      if (retry_orbit && near_real_axis(kind, dy)) {
        for (; x < w; x++)
          dst_row[x] = clamp_limit_count(retry_count(kind, (x-hw)*unit, dy, end), dlim);
      }
      if (returns.count) {
        for (; x < w; x++) {
          double dx = ((double)x - hw) * unit;
          double c = eval_returns(&returns, kind, dx, dy, end, ref, ref_last, zero, zlast);
          dst_row[x] = clamp_limit_count(checked_count(c, kind, dx, dy, end), dlim);
        }
      }
      if (mandel) {
        for (; x + 7 < w; x += 8) {
          double dxs[8] = {
            ((double)x - hw) * unit, ((double)(x + 1) - hw) * unit,
            ((double)(x + 2) - hw) * unit, ((double)(x + 3) - hw) * unit,
            ((double)(x + 4) - hw) * unit, ((double)(x + 5) - hw) * unit,
            ((double)(x + 6) - hw) * unit, ((double)(x + 7) - hw) * unit
          };
          double counts[8];
          eval_deep_8_m1(dxs, dy, start, safe_end, end, a, b, &setup.series, ref, ref_last, zero, zlast, counts);
          if (__builtin_expect(cancelled, 0) && retry_orbit) {
            for (int j = 0; j < 8; j++) counts[j] = retry_count(kind, dxs[j], dy, end);
            cancelled = 0;
          }
          for (int j = 0; j < 8; j++) dst_row[x + j] = clamp_limit_count(counts[j], dlim);
        }
        for (; x < w; x++) {
          double dx = ((double)x - hw) * unit;
          double lx = a * dx - b * dy, ly = a * dy + b * dx;
          if (setup.series.scale) series_point(&setup.series, dx, dy, &lx, &ly);
          double cnt;
          if (start == ref_last) {
            double u = ref[start << 1] + lx, v = ref[(start << 1) + 1] + ly, r = u * u + v * v;
            cnt = (r >= 256.0) ? k_smooth(start, r) : deep_scalar_m1(u, v, dx, dy, 0, start + 1, end, zero, zlast, zero, zlast);
          } else {
            cnt = deep_scalar_m1(lx, ly, dx, dy, start, start + 1, end, ref, ref_last, zero, zlast);
          }
          dst_row[x] = clamp_limit_count(checked_count(cnt, kind, dx, dy, end), dlim);
        }
      } else {
        for (; x + 7 < w; x += 8) {
          double dxs[8] = {
            ((double)x - hw) * unit, ((double)(x + 1) - hw) * unit,
            ((double)(x + 2) - hw) * unit, ((double)(x + 3) - hw) * unit,
            ((double)(x + 4) - hw) * unit, ((double)(x + 5) - hw) * unit,
            ((double)(x + 6) - hw) * unit, ((double)(x + 7) - hw) * unit
          };
          double counts[8];
          eval_deep_8_m0(dxs, dy, start, safe_end, end, a, b, &setup.series, ref, ref_last, zero, zlast, counts);
          if (__builtin_expect(cancelled, 0) && retry_orbit) {
            for (int j = 0; j < 8; j++) counts[j] = retry_count(kind, dxs[j], dy, end);
            cancelled = 0;
          }
          for (int j = 0; j < 8; j++) dst_row[x + j] = clamp_limit_count(counts[j], dlim);
        }
        for (; x < w; x++) {
          double dx = ((double)x - hw) * unit;
          double lx = a * dx - b * dy, ly = a * dy + b * dx;
          if (setup.series.scale) series_point(&setup.series, dx, dy, &lx, &ly);
          double cnt;
          if (start == ref_last) {
            double u = ref[start << 1] + lx, v = ref[(start << 1) + 1] + ly, r = u * u + v * v;
            cnt = (r >= 256.0) ? k_smooth(start, r) : deep_scalar_m0(u, v, 0, start + 1, end, zero, zlast, zero, zlast);
          } else {
            cnt = deep_scalar_m0(lx, ly, start, start + 1, end, ref, ref_last, zero, zlast);
          }
          dst_row[x] = clamp_limit_count(checked_count(cnt, kind, dx, dy, end), dlim);
        }
      }
      if (retry_orbit && k_fabs(centre_x) <= radius && (kind == 0 || kind >= 3)) {
        int col = (int)k_rint(hw - centre_x/unit);
        double dx = (col-hw)*unit;
        if (col >= 0 && col < w && near_imag_axis(kind, dx))
          dst_row[col] = clamp_limit_count(retry_count(kind, dx, dy, end), dlim);
      }
      if (ry > 0) {
        const double* prev = ry > first + 1 ? (ring + ((ry + 1) % 3) * w) : (const double*)0;
        const double* cur = ring + ((ry - 1) % 3) * w;
        shade_row_const_wave(out + (((ry - 1) * w) << 2), cur, prev, dst_row, w, y0 + ry - 1, pal, wave);
      }
    }
    if (bottom && rows > 0) {
      int last = rows - 1;
      const double* prev = last > first ? (ring + ((last + 2) % 3) * w) : (const double*)0;
      const double* cur = ring + (last % 3) * w;
      shade_row_const_wave(out + ((last * w) << 2), cur, prev, (const double*)0, w, y0 + last, pal, wave);
    }
    out += (rows * w) << 2;
  }
}

EXPORT void eval_deep_escape_points(
  const double* pts, int n_pts, double radius,
  int kind, int end,
  const double* ref, int ref_last, const double* zero, int zlast,
  double* out_counts
) {
  prepare_view(kind, ref, ref_last, end, radius);
  cancelled = 0;
  if (returns.count) {
    for (int i = 0; i < n_pts; i++) {
      double dx = pts[2*i], dy = pts[2*i+1];
      double c = eval_returns(&returns, kind, dx, dy, end, ref, ref_last, zero, zlast);
      cancelled |= near_real_axis(kind, dy) || near_imag_axis(kind, dx);
      out_counts[i] = checked_count(c, kind, dx, dy, end);
    }
    return;
  }
  if (kind >= 3) {
    int i = 0;
    while (i < n_pts) {
      double dy = pts[(i << 1) + 1];
      int run = 1;
      while (i + run < n_pts && run < 8 && pts[((i + run) << 1) + 1] == dy) run++;
      int start, safe_end;
      double x0_base, xx, y0_base, yx;
      deep_row_refine_folded(&setup, dy, radius, end, ref, ref_last, &start, &safe_end, &x0_base, &xx, &y0_base, &yx);
      if (run == 8) {
        double dxs[8];
        for (int j = 0; j < 8; j++) dxs[j] = pts[(i + j) << 1];
        double counts[8];
        if (kind == 4) eval_deep_folded_8_tricorn(dxs, dy, start, safe_end, end, x0_base, xx, y0_base, yx, ref, ref_last, counts);
        else           eval_deep_folded_8_ship(dxs, dy, start, safe_end, end, x0_base, xx, y0_base, yx, ref, ref_last, counts);
        for (int j = 0; j < 8; j++) out_counts[i + j] = counts[j];
      } else {
        for (int j = 0; j < run; j++) {
          double dx = pts[(i + j) << 1];
          double lx = x0_base + xx * dx, ly = y0_base + yx * dx;
          if (ref_last == 1) {
            double u = ref[2] + lx, v = ref[3] + ly, r = u * u + v * v;
            out_counts[i + j] = (r >= 256.0) ? k_smooth(1, r)
              : (kind == 4 ? deep_folded_scalar_tricorn(u, v, dx, dy, 0, start + 1, end, ref, ref_last)
                           : deep_folded_scalar_ship(u, v, dx, dy, 0, start + 1, end, ref, ref_last));
          } else {
            out_counts[i + j] = (kind == 4 ? deep_folded_scalar_tricorn(lx, ly, dx, dy, start, start + 1, end, ref, ref_last)
                                           : deep_folded_scalar_ship(lx, ly, dx, dy, start, start + 1, end, ref, ref_last));
          }
        }
      }
      for (int k = i; k < i+run; k++) cancelled |= near_imag_axis(kind, pts[2*k]);
      if ((cancelled || near_real_axis(kind, dy)) && retry_orbit) {
        for (int k = i; k < i+run; k++) out_counts[k] = retry_count(kind, pts[2*k], dy, end);
        cancelled = 0;
      }
      i += run;
    }
    return;
  }
  int mandel = (kind == 0);
  int start = setup.start, safe_end = setup.safe_end;
  double a = setup.a, b = setup.b;
  int i = 0;
  while (i < n_pts) {
    double dy = pts[(i << 1) + 1];
    int run = 1;
    while (i + run < n_pts && run < 8 && pts[((i + run) << 1) + 1] == dy) run++;
    if (run == 8) {
      double dxs[8];
      for (int j = 0; j < 8; j++) dxs[j] = pts[(i + j) << 1];
      double counts[8];
      if (mandel) eval_deep_8_m1(dxs, dy, start, safe_end, end, a, b, &setup.series, ref, ref_last, zero, zlast, counts);
      else        eval_deep_8_m0(dxs, dy, start, safe_end, end, a, b, &setup.series, ref, ref_last, zero, zlast, counts);
      for (int j = 0; j < 8; j++) out_counts[i + j] = counts[j];
    } else {
      for (int j = 0; j < run; j++) {
        double dx = pts[(i + j) << 1];
        double lx = a * dx - b * dy, ly = a * dy + b * dx;
        if (setup.series.scale) series_point(&setup.series, dx, dy, &lx, &ly);
        if (start == ref_last) {
          double u = ref[start << 1] + lx, v = ref[(start << 1) + 1] + ly, r = u * u + v * v;
          out_counts[i + j] = (r >= 256.0) ? k_smooth(start, r)
            : (mandel ? deep_scalar_m1(u, v, dx, dy, 0, start + 1, end, zero, zlast, zero, zlast)
                      : deep_scalar_m0(u, v, 0, start + 1, end, zero, zlast, zero, zlast));
        } else {
          out_counts[i + j] = mandel
            ? deep_scalar_m1(lx, ly, dx, dy, start, start + 1, end, ref, ref_last, zero, zlast)
            : deep_scalar_m0(lx, ly, start, start + 1, end, ref, ref_last, zero, zlast);
        }
      }
    }
    for (int k = i; k < i+run; k++) cancelled |= near_imag_axis(kind, pts[2*k]);
    if ((cancelled || near_real_axis(kind, dy)) && retry_orbit) {
      for (int k = i; k < i+run; k++) out_counts[k] = retry_count(kind, pts[2*k], dy, end);
      cancelled = 0;
    }
    i += run;
  }
}

EXPORT void render_deep_escape_bands(
  uint8_t* pxs, double* ring, int w, int full_h, double unit, double radius,
  int kind, int limit, int end,
  const double* ref, int ref_last, const double* zero, int zlast,
  const float* pal, double wave,
  const uint32_t* band_desc, int num_bands
) {
  render_deep_escape_impl(pxs, ring, w, (double)full_h * 0.5, unit, radius, kind, limit, end, ref, ref_last, zero, zlast, pal, wave, band_desc, num_bands);
}

// Entry point for deep escape-time rendering (computes linear prefix skip + full frame + band-limited shade).
EXPORT void render_deep_escape(
  uint8_t* pxs, double* ring, int w, int h, double unit, double radius,
  int kind, int limit, int end,
  const double* ref, int ref_last, const double* zero, int zlast,
  const float* pal, double wave, double origin_y
) {
  uint32_t desc[2] = { 0u, (uint32_t)h };
  render_deep_escape_impl(pxs, ring, w, origin_y, unit, radius, kind, limit, end, ref, ref_last, zero, zlast, pal, wave, desc, 1);
}

// Fast background-only fill when deep Mandelbrot disk is completely inside radius 1/4.
EXPORT void fill_deep_interior(uint8_t* pxs, int w, int h, double wave) {
  for (int y = 0; y < h; y++) {
    uint8_t* row = pxs + ((y * w) << 2);
    for (int x = 0; x < w; x++) {
      double base = 2.0 + 10.0 * k_grain(x, y) + wave;
      *(uint32_t*)(row + (x << 2)) = pack_rgba_f64(base, base + 3.0, base + 10.0);
    }
  }
}

// ---------- Deep Newton (4-wide SIMD128 + Fused Shade) ----------

static inline int newton_result(double u, double v, int n) {
  double re = u*(u*u - 3*v*v) - 1, im = v*(3*u*u - v*v);
  if (!(re*re + im*im < 1e-14)) return 120;
  return (u > 0 ? 0 : (v > 0 ? 40 : 80)) + (n % 40);
}

// Scalar finisher for Deep Newton direct phase (from iteration n with state u, v).
static inline int deep_newton_scalar_direct(double u, double v, int n, int limit) {
  const double third = 0.33333333333333333333;
  const double inv_ln15 = 2.4663034623764317; // 1 / ln(1.5)
  for (; n < limit; n++) {
    double au = k_fabs(u), av = k_fabs(v);
    double mag = au > av ? au : av;
    if (!(mag > 0 && mag < 1e300)) return 120;
    if (mag > 1e10) {
      int skip = (int)k_ceil(k_log(mag * 1e-9) * inv_ln15);
      double sc = k_pow_int(0.66666666666666666667, skip);
      u *= sc; v *= sc;
      n += skip - 1;
      continue;
    }
    double inv_r = 1.0 / (u * u + v * v);
    double a = u * inv_r, b = v * inv_r;
    double du = (a * a - b * b - u) * third;
    double dv = (-2.0 * a * b - v) * third;
    u += du; v += dv;
    if (du * du + dv * dv < 1e-9) return newton_result(u, v, n);
  }
  return 120;
}

static inline int deep_newton_scalar(
  double dx, double dy, const double* orb, int orb_len, int limit
) {
  const double third = 0.33333333333333333333;
  int n = 0;
  for (; n < orb_len - 1; n++) {
    const double* o = orb + n * 6;
    double a = o[0], b = o[1], r = o[2];
    if (dx * dx + dy * dy > 1e-10 * r) break;
    double inv_r = o[3], ar = o[4], br = o[5];
    double u = a + dx, v = b + dy;
    double inv_t = 1.0 / (u * u + v * v);
    double inv_rt = inv_r * inv_t;
    double p = (a * u - b * v) * inv_rt;
    double q = -(a * v + b * u) * inv_rt;
    double f = ar + u * inv_t;
    double g = -(br + v * inv_t);
    double re = (2.0 - p * f + q * g) * third;
    double im = -(p * g + q * f) * third;
    double next = re * dx - im * dy;
    dy = re * dy + im * dx;
    dx = next;
  }
  const double* o = orb + n * 6;
  return deep_newton_scalar_direct(o[0] + dx, o[1] + dy, n, limit);
}

static inline void eval_deep_newton_4(
  double dx0, double dx1, double dx2, double dx3, double dy,
  const double* orb, int orb_len, int limit, int out[4]
) {
  v128_t dxA = wasm_f64x2_make(dx0, dx1), dxB = wasm_f64x2_make(dx2, dx3);
  v128_t dyA = wasm_f64x2_splat(dy),      dyB = wasm_f64x2_splat(dy);
  const v128_t vthird = wasm_f64x2_splat(0.33333333333333333333);
  const v128_t vtwo = wasm_f64x2_splat(2.0);
  const v128_t vone = wasm_f64x2_splat(1.0);
  const v128_t v1e10 = wasm_f64x2_splat(1e10);
  const v128_t v1e9m = wasm_f64x2_splat(1e-9);
  const v128_t vzero = wasm_f64x2_const(0.0, 0.0);

  // Phase 1: 4-wide lockstep perturbation along reference orbit
  int n = 0;
  int diverged = 0;
  for (; n < orb_len - 1; n++) {
    const double* o = orb + n * 6;
    v128_t thresh = wasm_f64x2_splat(1e-10 * o[2]);
    v128_t dA = wasm_f64x2_add(wasm_f64x2_mul(dxA, dxA), wasm_f64x2_mul(dyA, dyA));
    v128_t dB = wasm_f64x2_add(wasm_f64x2_mul(dxB, dxB), wasm_f64x2_mul(dyB, dyB));
    v128_t brA = wasm_f64x2_gt(dA, thresh);
    v128_t brB = wasm_f64x2_gt(dB, thresh);
    if (__builtin_expect(wasm_v128_any_true(wasm_v128_or(brA, brB)), 0)) {
      int bmA = wasm_i64x2_bitmask(brA), bmB = wasm_i64x2_bitmask(brB);
      if (bmA == 3 && bmB == 3) break; // All 4 exit perturbation together -> stay 4-wide!
      diverged = 1;
      break;
    }
    v128_t va = wasm_f64x2_splat(o[0]), vb = wasm_f64x2_splat(o[1]);
    v128_t vir = wasm_f64x2_splat(o[3]), var = wasm_f64x2_splat(o[4]), vbr = wasm_f64x2_splat(o[5]);

    v128_t uA = wasm_f64x2_add(va, dxA), vA = wasm_f64x2_add(vb, dyA);
    v128_t uB = wasm_f64x2_add(va, dxB), vB = wasm_f64x2_add(vb, dyB);
    v128_t itA = wasm_f64x2_div(vone, wasm_f64x2_add(wasm_f64x2_mul(uA, uA), wasm_f64x2_mul(vA, vA)));
    v128_t itB = wasm_f64x2_div(vone, wasm_f64x2_add(wasm_f64x2_mul(uB, uB), wasm_f64x2_mul(vB, vB)));
    v128_t irtA = wasm_f64x2_mul(vir, itA), irtB = wasm_f64x2_mul(vir, itB);

    v128_t pA = wasm_f64x2_mul(wasm_f64x2_sub(wasm_f64x2_mul(va, uA), wasm_f64x2_mul(vb, vA)), irtA);
    v128_t qA = wasm_f64x2_neg(wasm_f64x2_mul(wasm_f64x2_add(wasm_f64x2_mul(va, vA), wasm_f64x2_mul(vb, uA)), irtA));
    v128_t pB = wasm_f64x2_mul(wasm_f64x2_sub(wasm_f64x2_mul(va, uB), wasm_f64x2_mul(vb, vB)), irtB);
    v128_t qB = wasm_f64x2_neg(wasm_f64x2_mul(wasm_f64x2_add(wasm_f64x2_mul(va, vB), wasm_f64x2_mul(vb, uB)), irtB));

    v128_t fA = wasm_f64x2_add(var, wasm_f64x2_mul(uA, itA));
    v128_t gA = wasm_f64x2_neg(wasm_f64x2_add(vbr, wasm_f64x2_mul(vA, itA)));
    v128_t fB = wasm_f64x2_add(var, wasm_f64x2_mul(uB, itB));
    v128_t gB = wasm_f64x2_neg(wasm_f64x2_add(vbr, wasm_f64x2_mul(vB, itB)));

    v128_t reA = wasm_f64x2_mul(wasm_f64x2_add(wasm_f64x2_sub(vtwo, wasm_f64x2_mul(pA, fA)), wasm_f64x2_mul(qA, gA)), vthird);
    v128_t imA = wasm_f64x2_neg(wasm_f64x2_mul(wasm_f64x2_add(wasm_f64x2_mul(pA, gA), wasm_f64x2_mul(qA, fA)), vthird));
    v128_t reB = wasm_f64x2_mul(wasm_f64x2_add(wasm_f64x2_sub(vtwo, wasm_f64x2_mul(pB, fB)), wasm_f64x2_mul(qB, gB)), vthird);
    v128_t imB = wasm_f64x2_neg(wasm_f64x2_mul(wasm_f64x2_add(wasm_f64x2_mul(pB, gB), wasm_f64x2_mul(qB, fB)), vthird));

    v128_t nxA = wasm_f64x2_sub(wasm_f64x2_mul(reA, dxA), wasm_f64x2_mul(imA, dyA));
    v128_t nyA = wasm_f64x2_add(wasm_f64x2_mul(reA, dyA), wasm_f64x2_mul(imA, dxA));
    v128_t nxB = wasm_f64x2_sub(wasm_f64x2_mul(reB, dxB), wasm_f64x2_mul(imB, dyB));
    v128_t nyB = wasm_f64x2_add(wasm_f64x2_mul(reB, dyB), wasm_f64x2_mul(imB, dxB));
    dxA = nxA; dyA = nyA; dxB = nxB; dyB = nyB;
  }

  if (diverged) {
    // Finish each pixel from step n
    double ldx[4] = { wasm_f64x2_extract_lane(dxA, 0), wasm_f64x2_extract_lane(dxA, 1), wasm_f64x2_extract_lane(dxB, 0), wasm_f64x2_extract_lane(dxB, 1) };
    double ldy[4] = { wasm_f64x2_extract_lane(dyA, 0), wasm_f64x2_extract_lane(dyA, 1), wasm_f64x2_extract_lane(dyB, 0), wasm_f64x2_extract_lane(dyB, 1) };
    const double third = 0.33333333333333333333;
    for (int i = 0; i < 4; i++) {
      double cx = ldx[i], cy = ldy[i];
      int m = n;
      for (; m < orb_len - 1; m++) {
        const double* o = orb + m * 6;
        double a = o[0], b = o[1], r = o[2];
        if (cx * cx + cy * cy > 1e-10 * r) break;
        double inv_r = o[3], ar = o[4], br = o[5];
        double u = a + cx, v = b + cy;
        double inv_t = 1.0 / (u * u + v * v);
        double inv_rt = inv_r * inv_t;
        double p = (a * u - b * v) * inv_rt;
        double q = -(a * v + b * u) * inv_rt;
        double f = ar + u * inv_t;
        double g = -(br + v * inv_t);
        double re = (2.0 - p * f + q * g) * third;
        double im = -(p * g + q * f) * third;
        double next = re * cx - im * cy;
        cy = re * cy + im * cx;
        cx = next;
      }
      const double* o = orb + m * 6;
      out[i] = deep_newton_scalar_direct(o[0] + cx, o[1] + cy, m, limit);
    }
    return;
  }

  // Phase 2: All 4 lanes enter direct complex Newton together at iteration n!
  const double* o = orb + n * 6;
  v128_t uA = wasm_f64x2_add(wasm_f64x2_splat(o[0]), dxA);
  v128_t vA = wasm_f64x2_add(wasm_f64x2_splat(o[1]), dyA);
  v128_t uB = wasm_f64x2_add(wasm_f64x2_splat(o[0]), dxB);
  v128_t vB = wasm_f64x2_add(wasm_f64x2_splat(o[1]), dyB);

  for (; n < limit; n++) {
    v128_t magA = wasm_f64x2_pmax(wasm_f64x2_abs(uA), wasm_f64x2_abs(vA));
    v128_t magB = wasm_f64x2_pmax(wasm_f64x2_abs(uB), wasm_f64x2_abs(vB));
    v128_t specA = wasm_v128_or(wasm_f64x2_eq(magA, vzero), wasm_f64x2_gt(magA, v1e10));
    v128_t specB = wasm_v128_or(wasm_f64x2_eq(magB, vzero), wasm_f64x2_gt(magB, v1e10));
    if (__builtin_expect(wasm_v128_any_true(wasm_v128_or(specA, specB)), 0)) {
      out[0] = deep_newton_scalar_direct(wasm_f64x2_extract_lane(uA, 0), wasm_f64x2_extract_lane(vA, 0), n, limit);
      out[1] = deep_newton_scalar_direct(wasm_f64x2_extract_lane(uA, 1), wasm_f64x2_extract_lane(vA, 1), n, limit);
      out[2] = deep_newton_scalar_direct(wasm_f64x2_extract_lane(uB, 0), wasm_f64x2_extract_lane(vB, 0), n, limit);
      out[3] = deep_newton_scalar_direct(wasm_f64x2_extract_lane(uB, 1), wasm_f64x2_extract_lane(vB, 1), n, limit);
      return;
    }

    v128_t irA = wasm_f64x2_div(vone, wasm_f64x2_add(wasm_f64x2_mul(uA, uA), wasm_f64x2_mul(vA, vA)));
    v128_t irB = wasm_f64x2_div(vone, wasm_f64x2_add(wasm_f64x2_mul(uB, uB), wasm_f64x2_mul(vB, vB)));
    v128_t aA = wasm_f64x2_mul(uA, irA), bA = wasm_f64x2_mul(vA, irA);
    v128_t aB = wasm_f64x2_mul(uB, irB), bB = wasm_f64x2_mul(vB, irB);

    v128_t duA = wasm_f64x2_mul(wasm_f64x2_sub(wasm_f64x2_sub(wasm_f64x2_mul(aA, aA), wasm_f64x2_mul(bA, bA)), uA), vthird);
    v128_t dvA = wasm_f64x2_mul(wasm_f64x2_sub(wasm_f64x2_neg(wasm_f64x2_mul(vtwo, wasm_f64x2_mul(aA, bA))), vA), vthird);
    v128_t duB = wasm_f64x2_mul(wasm_f64x2_sub(wasm_f64x2_sub(wasm_f64x2_mul(aB, aB), wasm_f64x2_mul(bB, bB)), uB), vthird);
    v128_t dvB = wasm_f64x2_mul(wasm_f64x2_sub(wasm_f64x2_neg(wasm_f64x2_mul(vtwo, wasm_f64x2_mul(aB, bB))), vB), vthird);

    uA = wasm_f64x2_add(uA, duA); vA = wasm_f64x2_add(vA, dvA);
    uB = wasm_f64x2_add(uB, duB); vB = wasm_f64x2_add(vB, dvB);

    v128_t convA = wasm_f64x2_lt(wasm_f64x2_add(wasm_f64x2_mul(duA, duA), wasm_f64x2_mul(dvA, dvA)), v1e9m);
    v128_t convB = wasm_f64x2_lt(wasm_f64x2_add(wasm_f64x2_mul(duB, duB), wasm_f64x2_mul(dvB, dvB)), v1e9m);
    if (__builtin_expect(wasm_v128_any_true(wasm_v128_or(convA, convB)), 0)) {
      int cmA = wasm_i64x2_bitmask(convA), cmB = wasm_i64x2_bitmask(convB);
      double lu[4] = { wasm_f64x2_extract_lane(uA, 0), wasm_f64x2_extract_lane(uA, 1), wasm_f64x2_extract_lane(uB, 0), wasm_f64x2_extract_lane(uB, 1) };
      double lv[4] = { wasm_f64x2_extract_lane(vA, 0), wasm_f64x2_extract_lane(vA, 1), wasm_f64x2_extract_lane(vB, 0), wasm_f64x2_extract_lane(vB, 1) };
      int cm = cmA | (cmB << 2);
      for (int i = 0; i < 4; i++) {
        if (cm & (1 << i)) {
          out[i] = newton_result(lu[i], lv[i], n);
        } else {
          out[i] = deep_newton_scalar_direct(lu[i], lv[i], n + 1, limit);
        }
      }
      return;
    }
  }
  for (int i = 0; i < 4; i++) out[i] = 120;
}

EXPORT void render_deep_newton(
  uint8_t* pxs, int w, int h, double unit,
  const double* orb, int orb_len, int limit,
  const float* nTbl, double wave
) {
  double hw = (double)w * 0.5, hh = (double)h * 0.5;
  uint32_t s = 14739u ^ 0x9e3779b9u;
  for (int y = 0; y < h; y++) {
    double dy = ((double)y - hh) * unit;
    uint8_t* row = pxs + ((y * w) << 2);
    int x = 0;
    for (; x + 3 < w; x += 4) {
      int cs[4];
      eval_deep_newton_4(
        ((double)x - hw) * unit,
        ((double)(x + 1) - hw) * unit,
        ((double)(x + 2) - hw) * unit,
        ((double)(x + 3) - hw) * unit,
        dy, orb, orb_len, limit, cs
      );
      for (int j = 0; j < 4; j++) {
        s = xorshift32(s);
        double base = 7.0 + ((double)(s & 1023u) * 0.009765625 - 5.0) + wave;
        const float* nc = nTbl + (cs[j] << 2);
        uint8_t* dst = row + ((x + j) << 2);
        dst[0] = clamp_u8(base + (double)nc[0]);
        dst[1] = clamp_u8(base + 3.0 + (double)nc[1]);
        dst[2] = clamp_u8(base + 10.0 + (double)nc[2]);
        dst[3] = 255;
      }
    }
    for (; x < w; x++) {
      int c = deep_newton_scalar(((double)x - hw) * unit, dy, orb, orb_len, limit);
      s = xorshift32(s);
      double base = 7.0 + ((double)(s & 1023u) * 0.009765625 - 5.0) + wave;
      const float* nc = nTbl + (c << 2);
      uint8_t* dst = row + (x << 2);
      dst[0] = clamp_u8(base + (double)nc[0]);
      dst[1] = clamp_u8(base + 3.0 + (double)nc[1]);
      dst[2] = clamp_u8(base + 10.0 + (double)nc[2]);
      dst[3] = 255;
    }
  }
}

// ---------- Shallow Escape-Time (Specialized SIMD128 Full & Adaptive Preview) ----------

static inline __attribute__((always_inline)) double eval_shallow_scalar_from_t(
  int kind, double px, double py, double u, double v, double u2, double v2,
  int n, int limMax, double ou, double ov, int period, int step
) {
  double jx = (kind == 1) ? -0.8 : -0.4;
  double jy = (kind == 1) ? 0.156 : 0.6;
  int lim = limMax < 32 ? limMax : 32;

  if (kind == 0) {
    for (; n < lim; n++) {
      v = 2.0 * u * v + py; u = u2 - v2 + px; u2 = u * u; v2 = v * v;
      if (u2 + v2 >= 256.0) return k_smooth(n + 1, u2 + v2);
    }
    if (n == lim && period == 0) { ou = u; ov = v; period = 16; step = 0; }
    for (; n < limMax; n++) {
      v = 2.0 * u * v + py; u = u2 - v2 + px; u2 = u * u; v2 = v * v;
      if (u2 + v2 >= 256.0) return k_smooth(n + 1, u2 + v2);
      if (k_fabs(u - ou) < 1e-12 && k_fabs(v - ov) < 1e-12) return -1.0;
      if (++step == period) { ou = u; ov = v; step = 0; period <<= 1; }
    }
    return -2.0;
  } else if (kind == 1) {
    for (; n < limMax; n++) {
      v = 2.0 * u * v + 0.156; u = u2 - v2 - 0.8; u2 = u * u; v2 = v * v;
      if (u2 + v2 >= 256.0) return k_smooth(n + 1, u2 + v2);
    }
    return -2.0;
  } else if (kind == 2) {
    for (; n < lim; n++) {
      v = 2.0 * u * v + jy; u = u2 - v2 + jx; u2 = u * u; v2 = v * v;
      if (u2 + v2 >= 256.0) return k_smooth(n + 1, u2 + v2);
    }
    if (n == lim && period == 0) { ou = u; ov = v; period = 16; step = 0; }
    for (; n < limMax; n++) {
      v = 2.0 * u * v + jy; u = u2 - v2 + jx; u2 = u * u; v2 = v * v;
      if (u2 + v2 >= 256.0) return k_smooth(n + 1, u2 + v2);
      if (k_fabs(u - ou) < 1e-12 && k_fabs(v - ov) < 1e-12) return -1.0;
      if (++step == period) { ou = u; ov = v; step = 0; period <<= 1; }
    }
    return -2.0;
  } else if (kind == 3) {
    for (; n < lim; n++) {
      double next = 2.0 * u * v; if (next < 0.0) next = -next;
      u = u2 - v2 + px; v = next + py; u2 = u * u; v2 = v * v;
      if (u2 + v2 >= 256.0) return k_smooth(n + 1, u2 + v2);
    }
    if (n == lim && period == 0) { ou = u; ov = v; period = 16; step = 0; }
    for (; n < limMax; n++) {
      double next = 2.0 * u * v; if (next < 0.0) next = -next;
      u = u2 - v2 + px; v = next + py; u2 = u * u; v2 = v * v;
      if (u2 + v2 >= 256.0) return k_smooth(n + 1, u2 + v2);
      if (k_fabs(u - ou) < 1e-12 && k_fabs(v - ov) < 1e-12) return -1.0;
      if (++step == period) { ou = u; ov = v; step = 0; period <<= 1; }
    }
    return -2.0;
  } else {
    for (; n < lim; n++) {
      v = -2.0 * u * v + py; u = u2 - v2 + px; u2 = u * u; v2 = v * v;
      if (u2 + v2 >= 256.0) return k_smooth(n + 1, u2 + v2);
    }
    if (n == lim && period == 0) { ou = u; ov = v; period = 16; step = 0; }
    for (; n < limMax; n++) {
      v = -2.0 * u * v + py; u = u2 - v2 + px; u2 = u * u; v2 = v * v;
      if (u2 + v2 >= 256.0) return k_smooth(n + 1, u2 + v2);
      if (k_fabs(u - ou) < 1e-12 && k_fabs(v - ov) < 1e-12) return -1.0;
      if (++step == period) { ou = u; ov = v; step = 0; period <<= 1; }
    }
    return -2.0;
  }
}

static __attribute__((noinline)) double eval_shallow_scalar_from(
  int kind, double px, double py, double u, double v, double u2, double v2,
  int n, int limMax, double ou, double ov, int period, int step
) {
  switch (kind) {
    case 0: return eval_shallow_scalar_from_t(0, px, py, u, v, u2, v2, n, limMax, ou, ov, period, step);
    case 1: return eval_shallow_scalar_from_t(1, px, py, u, v, u2, v2, n, limMax, ou, ov, period, step);
    case 2: return eval_shallow_scalar_from_t(2, px, py, u, v, u2, v2, n, limMax, ou, ov, period, step);
    case 3: return eval_shallow_scalar_from_t(3, px, py, u, v, u2, v2, n, limMax, ou, ov, period, step);
    default: return eval_shallow_scalar_from_t(4, px, py, u, v, u2, v2, n, limMax, ou, ov, period, step);
  }
}

static inline double eval_shallow_scalar(int kind, double px, double py, int max_iter) {
  int limMax = max_iter - 1;
  if (kind == 0) {
    double xm = px - 0.25, py2 = py * py, q = xm * xm + py2;
    if (q * (q + xm) <= 0.25 * py2 || (px + 1.0) * (px + 1.0) + py2 <= 0.0625) return -1.0;
    return eval_shallow_scalar_from_t(0, px, py, 0.0, 0.0, 0.0, 0.0, 0, limMax, 0.0, 0.0, 0, 0);
  } else if (kind == 1 || kind == 2) {
    double u2 = px * px, v2 = py * py;
    if (u2 + v2 >= 256.0) return k_smooth(0, u2 + v2);
    return eval_shallow_scalar_from(kind, px, py, px, py, u2, v2, 0, limMax, 0.0, 0.0, 0, 0);
  } else {
    if (px * px + py * py <= 0.0625) return -1.0;
    return eval_shallow_scalar_from(kind, px, py, 0.0, 0.0, 0.0, 0.0, 0, limMax, 0.0, 0.0, 0, 0);
  }
}

// 2-wide SIMD128 shallow escape-time finisher (compile-time specialized by kind)
static inline __attribute__((always_inline)) void eval_shallow_pair_from_t(
  int kind, double px0, double px1, double py,
  double u0, double v0, double u1, double v1,
  int n, int limMax, double ou0, double ov0, double ou1, double ov1,
  int period, int step, double* out0, double* out1
) {
  v128_t u = wasm_f64x2_make(u0, u1), v = wasm_f64x2_make(v0, v1);
  v128_t d = wasm_f64x2_sub(wasm_f64x2_mul(u, u), wasm_f64x2_mul(v, v));
  v128_t cx, cy;
  if (kind == 1) { cx = wasm_f64x2_splat(-0.8); cy = wasm_f64x2_splat(0.156); }
  else if (kind == 2) { cx = wasm_f64x2_splat(-0.4); cy = wasm_f64x2_splat(0.6); }
  else { cx = wasm_f64x2_make(px0, px1); cy = wasm_f64x2_splat(py); }

  const v128_t v256 = wasm_f64x2_splat(256.0);
  const v128_t veps = wasm_f64x2_splat(1e-12);
  int lim = (kind == 1) ? limMax : (limMax < 32 ? limMax : 32);
  int bsafe = (kind == 1 || kind == 2) ? 1 : (k_fabs(px0) + k_fabs(py) < 16.0 && k_fabs(px1) + k_fabs(py) < 16.0);

  #define PAIR_STEP() do { \
    v128_t _uv = wasm_f64x2_mul(u, v); \
    v128_t _t = wasm_f64x2_add(_uv, _uv); \
    if (kind == 3) _t = wasm_f64x2_abs(_t); \
    else if (kind == 4) _t = wasm_f64x2_neg(_t); \
    v = wasm_f64x2_add(_t, cy); \
    u = wasm_f64x2_add(d, cx); \
    d = wasm_f64x2_sub(wasm_f64x2_mul(u, u), wasm_f64x2_mul(v, v)); \
  } while (0)

  if (bsafe) {
    while (n + 4 <= lim) {
      v128_t su = u, sv = v;
      PAIR_STEP(); PAIR_STEP(); PAIR_STEP();
      v128_t uv = wasm_f64x2_mul(u, v), two_uv = wasm_f64x2_add(uv, uv);
      if (kind == 3) two_uv = wasm_f64x2_abs(two_uv);
      else if (kind == 4) two_uv = wasm_f64x2_neg(two_uv);
      v = wasm_f64x2_add(two_uv, cy); u = wasm_f64x2_add(d, cx);
      v128_t u2 = wasm_f64x2_mul(u, u), v2 = wasm_f64x2_mul(v, v);
      d = wasm_f64x2_sub(u2, v2);
      v128_t r = wasm_f64x2_add(u2, v2);
      if (__builtin_expect(!wasm_i64x2_all_true(wasm_f64x2_lt(r, v256)), 0)) {
        u = su; v = sv; d = wasm_f64x2_sub(wasm_f64x2_mul(u, u), wasm_f64x2_mul(v, v));
        break;
      }
      n += 4;
    }
  }

  for (; n < lim; n++) {
    v128_t uv = wasm_f64x2_mul(u, v);
    v128_t two_uv = wasm_f64x2_add(uv, uv);
    if (kind == 3) two_uv = wasm_f64x2_abs(two_uv);
    else if (kind == 4) two_uv = wasm_f64x2_neg(two_uv);
    v = wasm_f64x2_add(two_uv, cy);
    u = wasm_f64x2_add(d, cx);
    v128_t u2 = wasm_f64x2_mul(u, u);
    v128_t v2 = wasm_f64x2_mul(v, v);
    d = wasm_f64x2_sub(u2, v2);
    v128_t r = wasm_f64x2_add(u2, v2);
    v128_t esc = wasm_f64x2_ge(r, v256);
    if (__builtin_expect(wasm_v128_any_true(esc), 0)) {
      int em = wasm_i64x2_bitmask(esc);
      if (em == 3) {
        v128_t sm = k_smooth_2(n + 1, r);
        *out0 = wasm_f64x2_extract_lane(sm, 0);
        *out1 = wasm_f64x2_extract_lane(sm, 1);
        return;
      }
      if (em == 1) {
        *out0 = k_smooth(n + 1, wasm_f64x2_extract_lane(r, 0));
        double lu1 = wasm_f64x2_extract_lane(u, 1), lv1 = wasm_f64x2_extract_lane(v, 1);
        *out1 = eval_shallow_scalar_from(kind, px1, py, lu1, lv1, lu1 * lu1, lv1 * lv1, n + 1, limMax, 0.0, 0.0, 0, 0);
        return;
      }
      *out1 = k_smooth(n + 1, wasm_f64x2_extract_lane(r, 1));
      double lu0 = wasm_f64x2_extract_lane(u, 0), lv0 = wasm_f64x2_extract_lane(v, 0);
      *out0 = eval_shallow_scalar_from(kind, px0, py, lu0, lv0, lu0 * lu0, lv0 * lv0, n + 1, limMax, 0.0, 0.0, 0, 0);
      return;
    }
  }
  if (kind == 1) { *out0 = -2.0; *out1 = -2.0; return; }

  v128_t ou, ov;
  if (period == 0) { ou = u; ov = v; period = 16; step = 0; }
  else { ou = wasm_f64x2_make(ou0, ou1); ov = wasm_f64x2_make(ov0, ov1); }

  if (bsafe) {
    // Align to 4-step boundary within current period if needed, then batch K=4
    while (n < limMax && (step & 3) != 0) {
      v128_t uv = wasm_f64x2_mul(u, v), two_uv = wasm_f64x2_add(uv, uv);
      if (kind == 3) two_uv = wasm_f64x2_abs(two_uv);
      else if (kind == 4) two_uv = wasm_f64x2_neg(two_uv);
      v = wasm_f64x2_add(two_uv, cy); u = wasm_f64x2_add(d, cx);
      v128_t u2 = wasm_f64x2_mul(u, u), v2 = wasm_f64x2_mul(v, v);
      d = wasm_f64x2_sub(u2, v2);
      v128_t r = wasm_f64x2_add(u2, v2);
      v128_t esc = wasm_f64x2_ge(r, v256);
      v128_t per = wasm_f64x2_lt(wasm_f64x2_pmax(wasm_f64x2_abs(wasm_f64x2_sub(u, ou)), wasm_f64x2_abs(wasm_f64x2_sub(v, ov))), veps);
      if (__builtin_expect(wasm_v128_any_true(wasm_v128_or(esc, per)), 0)) {
        int em = wasm_i64x2_bitmask(esc), pm = wasm_i64x2_bitmask(per), done = em | pm;
        if (done == 3) {
          if (em == 3) { v128_t sm = k_smooth_2(n + 1, r); *out0 = wasm_f64x2_extract_lane(sm, 0); *out1 = wasm_f64x2_extract_lane(sm, 1); }
          else { *out0 = (em & 1) ? k_smooth(n + 1, wasm_f64x2_extract_lane(r, 0)) : -1.0; *out1 = (em & 2) ? k_smooth(n + 1, wasm_f64x2_extract_lane(r, 1)) : -1.0; }
          return;
        }
        int nstep = step, nper = period;
        v128_t nou = ou, nov = ov;
        if (++nstep == nper) { nou = u; nov = v; nstep = 0; nper <<= 1; }
        if (done == 1) {
          *out0 = (em & 1) ? k_smooth(n + 1, wasm_f64x2_extract_lane(r, 0)) : -1.0;
          double lu1 = wasm_f64x2_extract_lane(u, 1), lv1 = wasm_f64x2_extract_lane(v, 1);
          *out1 = eval_shallow_scalar_from(kind, px1, py, lu1, lv1, lu1 * lu1, lv1 * lv1, n + 1, limMax, wasm_f64x2_extract_lane(nou, 1), wasm_f64x2_extract_lane(nov, 1), nper, nstep);
          return;
        }
        *out1 = (em & 2) ? k_smooth(n + 1, wasm_f64x2_extract_lane(r, 1)) : -1.0;
        double lu0 = wasm_f64x2_extract_lane(u, 0), lv0 = wasm_f64x2_extract_lane(v, 0);
        *out0 = eval_shallow_scalar_from(kind, px0, py, lu0, lv0, lu0 * lu0, lv0 * lv0, n + 1, limMax, wasm_f64x2_extract_lane(nou, 0), wasm_f64x2_extract_lane(nov, 0), nper, nstep);
        return;
      }
      n++;
      if (++step == period) { ou = u; ov = v; step = 0; period <<= 1; }
    }
    while (n + 4 <= limMax) {
      v128_t su = u, sv = v;
      PAIR_STEP(); PAIR_STEP(); PAIR_STEP();
      v128_t uv = wasm_f64x2_mul(u, v), two_uv = wasm_f64x2_add(uv, uv);
      if (kind == 3) two_uv = wasm_f64x2_abs(two_uv);
      else if (kind == 4) two_uv = wasm_f64x2_neg(two_uv);
      v = wasm_f64x2_add(two_uv, cy); u = wasm_f64x2_add(d, cx);
      v128_t u2 = wasm_f64x2_mul(u, u), v2 = wasm_f64x2_mul(v, v);
      d = wasm_f64x2_sub(u2, v2);
      v128_t r = wasm_f64x2_add(u2, v2);
      v128_t per = wasm_f64x2_lt(wasm_f64x2_pmax(wasm_f64x2_abs(wasm_f64x2_sub(u, ou)), wasm_f64x2_abs(wasm_f64x2_sub(v, ov))), veps);
      if (__builtin_expect(!wasm_i64x2_all_true(wasm_f64x2_lt(r, v256)) | wasm_v128_any_true(per), 0)) {
        u = su; v = sv; d = wasm_f64x2_sub(wasm_f64x2_mul(u, u), wasm_f64x2_mul(v, v));
        break;
      }
      n += 4;
      step += 4;
      if (step == period) { ou = u; ov = v; step = 0; period <<= 1; }
    }
  }
  #undef PAIR_STEP

  for (; n < limMax; n++) {
    v128_t uv = wasm_f64x2_mul(u, v);
    v128_t two_uv = wasm_f64x2_add(uv, uv);
    if (kind == 3) two_uv = wasm_f64x2_abs(two_uv);
    else if (kind == 4) two_uv = wasm_f64x2_neg(two_uv);
    v = wasm_f64x2_add(two_uv, cy);
    u = wasm_f64x2_add(d, cx);
    v128_t u2 = wasm_f64x2_mul(u, u);
    v128_t v2 = wasm_f64x2_mul(v, v);
    d = wasm_f64x2_sub(u2, v2);
    v128_t r = wasm_f64x2_add(u2, v2);
    v128_t esc = wasm_f64x2_ge(r, v256);
    v128_t per = wasm_f64x2_lt(wasm_f64x2_pmax(wasm_f64x2_abs(wasm_f64x2_sub(u, ou)), wasm_f64x2_abs(wasm_f64x2_sub(v, ov))), veps);
    if (__builtin_expect(wasm_v128_any_true(wasm_v128_or(esc, per)), 0)) {
      int em = wasm_i64x2_bitmask(esc);
      int pm = wasm_i64x2_bitmask(per);
      int done = em | pm;
      if (done == 3) {
        if (em == 3) {
          v128_t sm = k_smooth_2(n + 1, r);
          *out0 = wasm_f64x2_extract_lane(sm, 0);
          *out1 = wasm_f64x2_extract_lane(sm, 1);
        } else {
          *out0 = (em & 1) ? k_smooth(n + 1, wasm_f64x2_extract_lane(r, 0)) : -1.0;
          *out1 = (em & 2) ? k_smooth(n + 1, wasm_f64x2_extract_lane(r, 1)) : -1.0;
        }
        return;
      }
      int nstep = step, nper = period;
      v128_t nou = ou, nov = ov;
      if (++nstep == nper) { nou = u; nov = v; nstep = 0; nper <<= 1; }
      if (done == 1) {
        *out0 = (em & 1) ? k_smooth(n + 1, wasm_f64x2_extract_lane(r, 0)) : -1.0;
        double lu1 = wasm_f64x2_extract_lane(u, 1), lv1 = wasm_f64x2_extract_lane(v, 1);
        *out1 = eval_shallow_scalar_from(kind, px1, py, lu1, lv1, lu1 * lu1, lv1 * lv1, n + 1, limMax,
          wasm_f64x2_extract_lane(nou, 1), wasm_f64x2_extract_lane(nov, 1), nper, nstep);
        return;
      }
      *out1 = (em & 2) ? k_smooth(n + 1, wasm_f64x2_extract_lane(r, 1)) : -1.0;
      double lu0 = wasm_f64x2_extract_lane(u, 0), lv0 = wasm_f64x2_extract_lane(v, 0);
      *out0 = eval_shallow_scalar_from(kind, px0, py, lu0, lv0, lu0 * lu0, lv0 * lv0, n + 1, limMax,
        wasm_f64x2_extract_lane(nou, 0), wasm_f64x2_extract_lane(nov, 0), nper, nstep);
      return;
    }
    if (++step == period) { ou = u; ov = v; step = 0; period <<= 1; }
  }
  *out0 = -2.0; *out1 = -2.0;
}

static __attribute__((noinline)) void eval_shallow_pair_from(
  int kind, double px0, double px1, double py,
  double u0, double v0, double u1, double v1,
  int n, int limMax, double ou0, double ov0, double ou1, double ov1,
  int period, int step, double* out0, double* out1
) {
  switch (kind) {
    case 0: eval_shallow_pair_from_t(0, px0, px1, py, u0, v0, u1, v1, n, limMax, ou0, ov0, ou1, ov1, period, step, out0, out1); break;
    case 1: eval_shallow_pair_from_t(1, px0, px1, py, u0, v0, u1, v1, n, limMax, ou0, ov0, ou1, ov1, period, step, out0, out1); break;
    case 2: eval_shallow_pair_from_t(2, px0, px1, py, u0, v0, u1, v1, n, limMax, ou0, ov0, ou1, ov1, period, step, out0, out1); break;
    case 3: eval_shallow_pair_from_t(3, px0, px1, py, u0, v0, u1, v1, n, limMax, ou0, ov0, ou1, ov1, period, step, out0, out1); break;
    default: eval_shallow_pair_from_t(4, px0, px1, py, u0, v0, u1, v1, n, limMax, ou0, ov0, ou1, ov1, period, step, out0, out1); break;
  }
}

// 4-wide (2x f64x2) zero-spill shallow escape-time evaluator, compile-time specialized by kind
static inline __attribute__((always_inline)) void eval_shallow_4_t(
  int kind, double px0, double px1, double px2, double px3, double py,
  int max_iter, int safe_lim, int batch_safe, double counts[4]
) {
  int limMax = max_iter - 1;
  double pxs[4] = { px0, px1, px2, px3 };

  // Quick bulk interior/initial-escape checks
  int skip_mask = 0;
  if (kind == 0) {
    double py2 = py * py;
    for (int i = 0; i < 4; i++) {
      double xm = pxs[i] - 0.25, q = xm * xm + py2;
      if (q * (q + xm) <= 0.25 * py2 || (pxs[i] + 1.0) * (pxs[i] + 1.0) + py2 <= 0.0625) {
        counts[i] = -1.0;
        skip_mask |= (1 << i);
      }
    }
  } else if (kind >= 3) {
    double py2 = py * py;
    for (int i = 0; i < 4; i++) {
      if (pxs[i] * pxs[i] + py2 <= 0.0625) {
        counts[i] = -1.0;
        skip_mask |= (1 << i);
      }
    }
  } else {
    double py2 = py * py;
    for (int i = 0; i < 4; i++) {
      double r = pxs[i] * pxs[i] + py2;
      if (r >= 256.0) {
        counts[i] = k_smooth(0, r);
        skip_mask |= (1 << i);
      }
    }
  }
  if (skip_mask == 15) return;
  if (skip_mask != 0) {
    int act[4], na = 0;
    for (int i = 0; i < 4; i++) if (!(skip_mask & (1 << i))) act[na++] = i;
    int julia_like = (kind == 1 || kind == 2);
    if (na == 1) {
      int i0 = act[0];
      double u0 = julia_like ? pxs[i0] : 0.0, v0 = julia_like ? py : 0.0;
      counts[i0] = eval_shallow_scalar_from(kind, pxs[i0], py, u0, v0, u0 * u0, v0 * v0, 0, limMax, 0.0, 0.0, 0, 0);
    } else if (na == 2) {
      int i0 = act[0], i1 = act[1];
      double u0 = julia_like ? pxs[i0] : 0.0, v0 = julia_like ? py : 0.0;
      double u1 = julia_like ? pxs[i1] : 0.0, v1 = julia_like ? py : 0.0;
      eval_shallow_pair_from(kind, pxs[i0], pxs[i1], py, u0, v0, u1, v1, 0, limMax, 0.0, 0.0, 0.0, 0.0, 0, 0, &counts[i0], &counts[i1]);
    } else {
      int i0 = act[0], i1 = act[1], i2 = act[2];
      double u0 = julia_like ? pxs[i0] : 0.0, v0 = julia_like ? py : 0.0;
      double u1 = julia_like ? pxs[i1] : 0.0, v1 = julia_like ? py : 0.0;
      double u2 = julia_like ? pxs[i2] : 0.0, v2 = julia_like ? py : 0.0;
      eval_shallow_pair_from(kind, pxs[i0], pxs[i1], py, u0, v0, u1, v1, 0, limMax, 0.0, 0.0, 0.0, 0.0, 0, 0, &counts[i0], &counts[i1]);
      counts[i2] = eval_shallow_scalar_from(kind, pxs[i2], py, u2, v2, u2 * u2, v2 * v2, 0, limMax, 0.0, 0.0, 0, 0);
    }
    return;
  }

  v128_t uA, vA, uB, vB, cxA, cxB, cy;
  if (kind == 1 || kind == 2) {
    uA = wasm_f64x2_make(px0, px1); uB = wasm_f64x2_make(px2, px3);
    vA = wasm_f64x2_splat(py);      vB = wasm_f64x2_splat(py);
    cxA = cxB = wasm_f64x2_splat(kind == 1 ? -0.8 : -0.4);
    cy = wasm_f64x2_splat(kind == 1 ? 0.156 : 0.6);
  } else {
    uA = vA = uB = vB = wasm_f64x2_const(0.0, 0.0);
    cxA = wasm_f64x2_make(px0, px1); cxB = wasm_f64x2_make(px2, px3);
    cy = wasm_f64x2_splat(py);
  }
  v128_t dA = wasm_f64x2_sub(wasm_f64x2_mul(uA, uA), wasm_f64x2_mul(vA, vA));
  v128_t dB = wasm_f64x2_sub(wasm_f64x2_mul(uB, uB), wasm_f64x2_mul(vB, vB));

  const v128_t v256 = wasm_f64x2_splat(256.0);
  const v128_t veps = wasm_f64x2_splat(1e-12);
  int lim = (kind == 1) ? limMax : (limMax < 32 ? limMax : 32);
  int n = 0;

  #define SHALLOW_STEP_PAIR(U, V, D, CX) do { \
    v128_t _uv = wasm_f64x2_mul(U, V); \
    v128_t _t = wasm_f64x2_add(_uv, _uv); \
    if (kind == 3) _t = wasm_f64x2_abs(_t); \
    else if (kind == 4) _t = wasm_f64x2_neg(_t); \
    V = wasm_f64x2_add(_t, cy); \
    U = wasm_f64x2_add(D, CX); \
    D = wasm_f64x2_sub(wasm_f64x2_mul(U, U), wasm_f64x2_mul(V, V)); \
  } while (0)

  // Rigorously branchless safe prefix (no pixel in viewport can escape before safe_lim)
  for (; n < safe_lim; n++) {
    SHALLOW_STEP_PAIR(uA, vA, dA, cxA);
    SHALLOW_STEP_PAIR(uB, vB, dB, cxB);
  }

  if (batch_safe && kind == 1) {
    while (n + 4 <= lim) {
      v128_t suA = uA, svA = vA, suB = uB, svB = vB;
      SHALLOW_STEP_PAIR(uA, vA, dA, cxA); SHALLOW_STEP_PAIR(uB, vB, dB, cxB);
      SHALLOW_STEP_PAIR(uA, vA, dA, cxA); SHALLOW_STEP_PAIR(uB, vB, dB, cxB);
      SHALLOW_STEP_PAIR(uA, vA, dA, cxA); SHALLOW_STEP_PAIR(uB, vB, dB, cxB);
      v128_t rA, rB;
      {
        v128_t uvA = wasm_f64x2_mul(uA, vA), tA = wasm_f64x2_add(uvA, uvA);
        if (kind == 3) tA = wasm_f64x2_abs(tA); else if (kind == 4) tA = wasm_f64x2_neg(tA);
        vA = wasm_f64x2_add(tA, cy); uA = wasm_f64x2_add(dA, cxA);
        v128_t u2 = wasm_f64x2_mul(uA, uA), v2 = wasm_f64x2_mul(vA, vA);
        dA = wasm_f64x2_sub(u2, v2); rA = wasm_f64x2_add(u2, v2);
      }
      {
        v128_t uvB = wasm_f64x2_mul(uB, vB), tB = wasm_f64x2_add(uvB, uvB);
        if (kind == 3) tB = wasm_f64x2_abs(tB); else if (kind == 4) tB = wasm_f64x2_neg(tB);
        vB = wasm_f64x2_add(tB, cy); uB = wasm_f64x2_add(dB, cxB);
        v128_t u2 = wasm_f64x2_mul(uB, uB), v2 = wasm_f64x2_mul(vB, vB);
        dB = wasm_f64x2_sub(u2, v2); rB = wasm_f64x2_add(u2, v2);
      }
      if (__builtin_expect(!wasm_i64x2_all_true(wasm_v128_and(wasm_f64x2_lt(rA, v256), wasm_f64x2_lt(rB, v256))), 0)) {
        uA = suA; vA = svA; dA = wasm_f64x2_sub(wasm_f64x2_mul(uA, uA), wasm_f64x2_mul(vA, vA));
        uB = suB; vB = svB; dB = wasm_f64x2_sub(wasm_f64x2_mul(uB, uB), wasm_f64x2_mul(vB, vB));
        break;
      }
      n += 4;
    }
  }

  for (; n < lim; n++) {
    v128_t rA, rB;
    {
      v128_t uvA = wasm_f64x2_mul(uA, vA);
      v128_t tA = wasm_f64x2_add(uvA, uvA);
      if (kind == 3) tA = wasm_f64x2_abs(tA);
      else if (kind == 4) tA = wasm_f64x2_neg(tA);
      vA = wasm_f64x2_add(tA, cy); uA = wasm_f64x2_add(dA, cxA);
      v128_t u2 = wasm_f64x2_mul(uA, uA), v2 = wasm_f64x2_mul(vA, vA);
      dA = wasm_f64x2_sub(u2, v2); rA = wasm_f64x2_add(u2, v2);
    }
    {
      v128_t uvB = wasm_f64x2_mul(uB, vB);
      v128_t tB = wasm_f64x2_add(uvB, uvB);
      if (kind == 3) tB = wasm_f64x2_abs(tB);
      else if (kind == 4) tB = wasm_f64x2_neg(tB);
      vB = wasm_f64x2_add(tB, cy); uB = wasm_f64x2_add(dB, cxB);
      v128_t u2 = wasm_f64x2_mul(uB, uB), v2 = wasm_f64x2_mul(vB, vB);
      dB = wasm_f64x2_sub(u2, v2); rB = wasm_f64x2_add(u2, v2);
    }
    v128_t escA = wasm_f64x2_ge(rA, v256), escB = wasm_f64x2_ge(rB, v256);
    if (__builtin_expect(wasm_v128_any_true(wasm_v128_or(escA, escB)), 0)) {
      int emA = wasm_i64x2_bitmask(escA), emB = wasm_i64x2_bitmask(escB);
      if (emA == 3 && emB == 3) {
        k_smooth_4(n + 1, rA, rB, counts);
        return;
      }
      int em = emA | (emB << 2);
      double lu[4] = { wasm_f64x2_extract_lane(uA, 0), wasm_f64x2_extract_lane(uA, 1), wasm_f64x2_extract_lane(uB, 0), wasm_f64x2_extract_lane(uB, 1) };
      double lv[4] = { wasm_f64x2_extract_lane(vA, 0), wasm_f64x2_extract_lane(vA, 1), wasm_f64x2_extract_lane(vB, 0), wasm_f64x2_extract_lane(vB, 1) };
      double lr[4] = { wasm_f64x2_extract_lane(rA, 0), wasm_f64x2_extract_lane(rA, 1), wasm_f64x2_extract_lane(rB, 0), wasm_f64x2_extract_lane(rB, 1) };
      int act[4], na = 0;
      for (int i = 0; i < 4; i++) {
        if (em & (1 << i)) counts[i] = k_smooth(n + 1, lr[i]);
        else act[na++] = i;
      }
      if (na == 1) {
        int i0 = act[0];
        counts[i0] = eval_shallow_scalar_from(kind, pxs[i0], py, lu[i0], lv[i0], lu[i0]*lu[i0], lv[i0]*lv[i0], n + 1, limMax, 0.0, 0.0, 0, 0);
      } else if (na == 2) {
        int i0 = act[0], i1 = act[1];
        eval_shallow_pair_from(kind, pxs[i0], pxs[i1], py, lu[i0], lv[i0], lu[i1], lv[i1], n + 1, limMax, 0.0, 0.0, 0.0, 0.0, 0, 0, &counts[i0], &counts[i1]);
      } else if (na == 3) {
        int i0 = act[0], i1 = act[1], i2 = act[2];
        eval_shallow_pair_from(kind, pxs[i0], pxs[i1], py, lu[i0], lv[i0], lu[i1], lv[i1], n + 1, limMax, 0.0, 0.0, 0.0, 0.0, 0, 0, &counts[i0], &counts[i1]);
        counts[i2] = eval_shallow_scalar_from(kind, pxs[i2], py, lu[i2], lv[i2], lu[i2]*lu[i2], lv[i2]*lv[i2], n + 1, limMax, 0.0, 0.0, 0, 0);
      }
      return;
    }
  }
  if (kind == 1) { counts[0] = -2.0; counts[1] = -2.0; counts[2] = -2.0; counts[3] = -2.0; return; }

  v128_t ouA = uA, ovA = vA, ouB = uB, ovB = vB;
  int period = 16, step = 0;

  // K=4 batched escape + periodicity check for n >= 32 (every period 16, 32, 64... is a multiple of 4)
  if (batch_safe) {
    while (n + 4 <= limMax) {
      v128_t suA = uA, svA = vA, suB = uB, svB = vB;
      SHALLOW_STEP_PAIR(uA, vA, dA, cxA); SHALLOW_STEP_PAIR(uB, vB, dB, cxB);
      SHALLOW_STEP_PAIR(uA, vA, dA, cxA); SHALLOW_STEP_PAIR(uB, vB, dB, cxB);
      SHALLOW_STEP_PAIR(uA, vA, dA, cxA); SHALLOW_STEP_PAIR(uB, vB, dB, cxB);
      v128_t rA, rB;
      {
        v128_t uvA = wasm_f64x2_mul(uA, vA), tA = wasm_f64x2_add(uvA, uvA);
        if (kind == 3) tA = wasm_f64x2_abs(tA); else if (kind == 4) tA = wasm_f64x2_neg(tA);
        vA = wasm_f64x2_add(tA, cy); uA = wasm_f64x2_add(dA, cxA);
        v128_t u2 = wasm_f64x2_mul(uA, uA), v2 = wasm_f64x2_mul(vA, vA);
        dA = wasm_f64x2_sub(u2, v2); rA = wasm_f64x2_add(u2, v2);
      }
      {
        v128_t uvB = wasm_f64x2_mul(uB, vB), tB = wasm_f64x2_add(uvB, uvB);
        if (kind == 3) tB = wasm_f64x2_abs(tB); else if (kind == 4) tB = wasm_f64x2_neg(tB);
        vB = wasm_f64x2_add(tB, cy); uB = wasm_f64x2_add(dB, cxB);
        v128_t u2 = wasm_f64x2_mul(uB, uB), v2 = wasm_f64x2_mul(vB, vB);
        dB = wasm_f64x2_sub(u2, v2); rB = wasm_f64x2_add(u2, v2);
      }
      v128_t perA = wasm_f64x2_lt(wasm_f64x2_pmax(wasm_f64x2_abs(wasm_f64x2_sub(uA, ouA)), wasm_f64x2_abs(wasm_f64x2_sub(vA, ovA))), veps);
      v128_t perB = wasm_f64x2_lt(wasm_f64x2_pmax(wasm_f64x2_abs(wasm_f64x2_sub(uB, ouB)), wasm_f64x2_abs(wasm_f64x2_sub(vB, ovB))), veps);
      if (__builtin_expect(!wasm_i64x2_all_true(wasm_v128_and(wasm_f64x2_lt(rA, v256), wasm_f64x2_lt(rB, v256))) | wasm_v128_any_true(wasm_v128_or(perA, perB)), 0)) {
        uA = suA; vA = svA; dA = wasm_f64x2_sub(wasm_f64x2_mul(uA, uA), wasm_f64x2_mul(vA, vA));
        uB = suB; vB = svB; dB = wasm_f64x2_sub(wasm_f64x2_mul(uB, uB), wasm_f64x2_mul(vB, vB));
        break;
      }
      n += 4;
      step += 4;
      if (step == period) { ouA = uA; ovA = vA; ouB = uB; ovB = vB; step = 0; period <<= 1; }
    }
  }
  #undef SHALLOW_STEP_PAIR

  for (; n < limMax; n++) {
    v128_t trig;
    {
      v128_t uvA = wasm_f64x2_mul(uA, vA);
      v128_t tA = wasm_f64x2_add(uvA, uvA);
      if (kind == 3) tA = wasm_f64x2_abs(tA);
      else if (kind == 4) tA = wasm_f64x2_neg(tA);
      vA = wasm_f64x2_add(tA, cy); uA = wasm_f64x2_add(dA, cxA);
      v128_t u2 = wasm_f64x2_mul(uA, uA), v2 = wasm_f64x2_mul(vA, vA);
      dA = wasm_f64x2_sub(u2, v2);
      v128_t rA = wasm_f64x2_add(u2, v2);
      v128_t perA = wasm_f64x2_lt(wasm_f64x2_pmax(wasm_f64x2_abs(wasm_f64x2_sub(uA, ouA)), wasm_f64x2_abs(wasm_f64x2_sub(vA, ovA))), veps);
      trig = wasm_v128_or(wasm_f64x2_ge(rA, v256), perA);
    }
    {
      v128_t uvB = wasm_f64x2_mul(uB, vB);
      v128_t tB = wasm_f64x2_add(uvB, uvB);
      if (kind == 3) tB = wasm_f64x2_abs(tB);
      else if (kind == 4) tB = wasm_f64x2_neg(tB);
      vB = wasm_f64x2_add(tB, cy); uB = wasm_f64x2_add(dB, cxB);
      v128_t u2 = wasm_f64x2_mul(uB, uB), v2 = wasm_f64x2_mul(vB, vB);
      dB = wasm_f64x2_sub(u2, v2);
      v128_t rB = wasm_f64x2_add(u2, v2);
      v128_t perB = wasm_f64x2_lt(wasm_f64x2_pmax(wasm_f64x2_abs(wasm_f64x2_sub(uB, ouB)), wasm_f64x2_abs(wasm_f64x2_sub(vB, ovB))), veps);
      trig = wasm_v128_or(trig, wasm_v128_or(wasm_f64x2_ge(rB, v256), perB));
    }
    if (__builtin_expect(wasm_v128_any_true(trig), 0)) {
      v128_t rA = wasm_f64x2_add(wasm_f64x2_mul(uA, uA), wasm_f64x2_mul(vA, vA));
      v128_t rB = wasm_f64x2_add(wasm_f64x2_mul(uB, uB), wasm_f64x2_mul(vB, vB));
      v128_t escA = wasm_f64x2_ge(rA, v256), escB = wasm_f64x2_ge(rB, v256);
      v128_t perA = wasm_f64x2_lt(wasm_f64x2_pmax(wasm_f64x2_abs(wasm_f64x2_sub(uA, ouA)), wasm_f64x2_abs(wasm_f64x2_sub(vA, ovA))), veps);
      v128_t perB = wasm_f64x2_lt(wasm_f64x2_pmax(wasm_f64x2_abs(wasm_f64x2_sub(uB, ouB)), wasm_f64x2_abs(wasm_f64x2_sub(vB, ovB))), veps);
      int emA = wasm_i64x2_bitmask(escA), emB = wasm_i64x2_bitmask(escB);
      int pmA = wasm_i64x2_bitmask(perA), pmB = wasm_i64x2_bitmask(perB);
      int em = emA | (emB << 2), pm = pmA | (pmB << 2);
      int done = em | pm;
      if (done == 15) {
        if (em == 15) {
          k_smooth_4(n + 1, rA, rB, counts);
        } else {
          double lr[4] = { wasm_f64x2_extract_lane(rA, 0), wasm_f64x2_extract_lane(rA, 1), wasm_f64x2_extract_lane(rB, 0), wasm_f64x2_extract_lane(rB, 1) };
          for (int i = 0; i < 4; i++) counts[i] = (em & (1 << i)) ? k_smooth(n + 1, lr[i]) : -1.0;
        }
        return;
      }
      double lr[4] = { wasm_f64x2_extract_lane(rA, 0), wasm_f64x2_extract_lane(rA, 1), wasm_f64x2_extract_lane(rB, 0), wasm_f64x2_extract_lane(rB, 1) };
      if (++step == period) { ouA = uA; ovA = vA; ouB = uB; ovB = vB; step = 0; period <<= 1; }
      double lu[4] = { wasm_f64x2_extract_lane(uA, 0), wasm_f64x2_extract_lane(uA, 1), wasm_f64x2_extract_lane(uB, 0), wasm_f64x2_extract_lane(uB, 1) };
      double lv[4] = { wasm_f64x2_extract_lane(vA, 0), wasm_f64x2_extract_lane(vA, 1), wasm_f64x2_extract_lane(vB, 0), wasm_f64x2_extract_lane(vB, 1) };
      double lou[4] = { wasm_f64x2_extract_lane(ouA, 0), wasm_f64x2_extract_lane(ouA, 1), wasm_f64x2_extract_lane(ouB, 0), wasm_f64x2_extract_lane(ouB, 1) };
      double lov[4] = { wasm_f64x2_extract_lane(ovA, 0), wasm_f64x2_extract_lane(ovA, 1), wasm_f64x2_extract_lane(ovB, 0), wasm_f64x2_extract_lane(ovB, 1) };
      int act[4], na = 0;
      for (int i = 0; i < 4; i++) {
        if (done & (1 << i)) counts[i] = (em & (1 << i)) ? k_smooth(n + 1, lr[i]) : -1.0;
        else act[na++] = i;
      }
      if (na == 1) {
        int i0 = act[0];
        counts[i0] = eval_shallow_scalar_from(kind, pxs[i0], py, lu[i0], lv[i0], lu[i0]*lu[i0], lv[i0]*lv[i0], n + 1, limMax, lou[i0], lov[i0], period, step);
      } else if (na == 2) {
        int i0 = act[0], i1 = act[1];
        eval_shallow_pair_from(kind, pxs[i0], pxs[i1], py, lu[i0], lv[i0], lu[i1], lv[i1], n + 1, limMax, lou[i0], lov[i0], lou[i1], lov[i1], period, step, &counts[i0], &counts[i1]);
      } else if (na == 3) {
        int i0 = act[0], i1 = act[1], i2 = act[2];
        eval_shallow_pair_from(kind, pxs[i0], pxs[i1], py, lu[i0], lv[i0], lu[i1], lv[i1], n + 1, limMax, lou[i0], lov[i0], lou[i1], lov[i1], period, step, &counts[i0], &counts[i1]);
        counts[i2] = eval_shallow_scalar_from(kind, pxs[i2], py, lu[i2], lv[i2], lu[i2]*lu[i2], lv[i2]*lv[i2], n + 1, limMax, lou[i2], lov[i2], period, step);
      }
      return;
    }
    if (++step == period) { ouA = uA; ovA = vA; ouB = uB; ovB = vB; step = 0; period <<= 1; }
  }
  counts[0] = -2.0; counts[1] = -2.0; counts[2] = -2.0; counts[3] = -2.0;
}

static __attribute__((noinline)) void eval_shallow_4_k0(double p0, double p1, double p2, double p3, double py, int max_iter, int safe_lim, int bs, double c[4]) { eval_shallow_4_t(0, p0, p1, p2, p3, py, max_iter, safe_lim, bs, c); }
static __attribute__((noinline)) void eval_shallow_4_k1(double p0, double p1, double p2, double p3, double py, int max_iter, int safe_lim, int bs, double c[4]) { eval_shallow_4_t(1, p0, p1, p2, p3, py, max_iter, safe_lim, bs, c); }
static __attribute__((noinline)) void eval_shallow_4_k2(double p0, double p1, double p2, double p3, double py, int max_iter, int safe_lim, int bs, double c[4]) { eval_shallow_4_t(2, p0, p1, p2, p3, py, max_iter, safe_lim, bs, c); }
static __attribute__((noinline)) void eval_shallow_4_k3(double p0, double p1, double p2, double p3, double py, int max_iter, int safe_lim, int bs, double c[4]) { eval_shallow_4_t(3, p0, p1, p2, p3, py, max_iter, safe_lim, bs, c); }
static __attribute__((noinline)) void eval_shallow_4_k4(double p0, double p1, double p2, double p3, double py, int max_iter, int safe_lim, int bs, double c[4]) { eval_shallow_4_t(4, p0, p1, p2, p3, py, max_iter, safe_lim, bs, c); }

// 4-wide finisher starting from (uA, vA, uB, vB) at iteration n = safe_lim (no redundant checks!).
static inline __attribute__((always_inline)) void eval_shallow_4_from_safe_t(
  int kind, const double pxs[4], double py,
  v128_t uA, v128_t vA, v128_t uB, v128_t vB,
  int n, int limMax, int batch_safe, double counts[4]
) {
  v128_t cxA, cxB, cy;
  if (kind == 1 || kind == 2) {
    cxA = cxB = wasm_f64x2_splat(kind == 1 ? -0.8 : -0.4);
    cy = wasm_f64x2_splat(kind == 1 ? 0.156 : 0.6);
  } else {
    cxA = wasm_v128_load(pxs); cxB = wasm_v128_load(pxs + 2);
    cy = wasm_f64x2_splat(py);
  }
  v128_t dA = wasm_f64x2_sub(wasm_f64x2_mul(uA, uA), wasm_f64x2_mul(vA, vA));
  v128_t dB = wasm_f64x2_sub(wasm_f64x2_mul(uB, uB), wasm_f64x2_mul(vB, vB));
  const v128_t v256 = wasm_f64x2_splat(256.0);
  const v128_t veps = wasm_f64x2_splat(1e-12);
  int lim = (kind == 1) ? limMax : (limMax < 32 ? limMax : 32);

  #define SH4S_STEP(U, V, D, CX) do { \
    v128_t _uv = wasm_f64x2_mul(U, V); \
    v128_t _t = wasm_f64x2_add(_uv, _uv); \
    if (kind == 3) _t = wasm_f64x2_abs(_t); \
    else if (kind == 4) _t = wasm_f64x2_neg(_t); \
    V = wasm_f64x2_add(_t, cy); \
    U = wasm_f64x2_add(D, CX); \
    D = wasm_f64x2_sub(wasm_f64x2_mul(U, U), wasm_f64x2_mul(V, V)); \
  } while (0)

  for (; n < lim; n++) {
    v128_t rA, rB;
    {
      v128_t uvA = wasm_f64x2_mul(uA, vA), tA = wasm_f64x2_add(uvA, uvA);
      if (kind == 3) tA = wasm_f64x2_abs(tA); else if (kind == 4) tA = wasm_f64x2_neg(tA);
      vA = wasm_f64x2_add(tA, cy); uA = wasm_f64x2_add(dA, cxA);
      v128_t u2 = wasm_f64x2_mul(uA, uA), v2 = wasm_f64x2_mul(vA, vA);
      dA = wasm_f64x2_sub(u2, v2); rA = wasm_f64x2_add(u2, v2);
    }
    {
      v128_t uvB = wasm_f64x2_mul(uB, vB), tB = wasm_f64x2_add(uvB, uvB);
      if (kind == 3) tB = wasm_f64x2_abs(tB); else if (kind == 4) tB = wasm_f64x2_neg(tB);
      vB = wasm_f64x2_add(tB, cy); uB = wasm_f64x2_add(dB, cxB);
      v128_t u2 = wasm_f64x2_mul(uB, uB), v2 = wasm_f64x2_mul(vB, vB);
      dB = wasm_f64x2_sub(u2, v2); rB = wasm_f64x2_add(u2, v2);
    }
    v128_t escA = wasm_f64x2_ge(rA, v256), escB = wasm_f64x2_ge(rB, v256);
    if (__builtin_expect(wasm_v128_any_true(wasm_v128_or(escA, escB)), 0)) {
      int emA = wasm_i64x2_bitmask(escA), emB = wasm_i64x2_bitmask(escB);
      if (emA == 3 && emB == 3) {
        k_smooth_4(n + 1, rA, rB, counts);
        return;
      }
      int em = emA | (emB << 2);
      double lu[4] = { wasm_f64x2_extract_lane(uA, 0), wasm_f64x2_extract_lane(uA, 1), wasm_f64x2_extract_lane(uB, 0), wasm_f64x2_extract_lane(uB, 1) };
      double lv[4] = { wasm_f64x2_extract_lane(vA, 0), wasm_f64x2_extract_lane(vA, 1), wasm_f64x2_extract_lane(vB, 0), wasm_f64x2_extract_lane(vB, 1) };
      double lr[4] = { wasm_f64x2_extract_lane(rA, 0), wasm_f64x2_extract_lane(rA, 1), wasm_f64x2_extract_lane(rB, 0), wasm_f64x2_extract_lane(rB, 1) };
      int act[4], na = 0;
      for (int i = 0; i < 4; i++) {
        if (em & (1 << i)) counts[i] = k_smooth(n + 1, lr[i]);
        else act[na++] = i;
      }
      if (na == 1) {
        int i0 = act[0];
        counts[i0] = eval_shallow_scalar_from(kind, pxs[i0], py, lu[i0], lv[i0], lu[i0]*lu[i0], lv[i0]*lv[i0], n + 1, limMax, 0.0, 0.0, 0, 0);
      } else if (na == 2) {
        int i0 = act[0], i1 = act[1];
        eval_shallow_pair_from(kind, pxs[i0], pxs[i1], py, lu[i0], lv[i0], lu[i1], lv[i1], n + 1, limMax, 0.0, 0.0, 0.0, 0.0, 0, 0, &counts[i0], &counts[i1]);
      } else if (na == 3) {
        int i0 = act[0], i1 = act[1], i2 = act[2];
        eval_shallow_pair_from(kind, pxs[i0], pxs[i1], py, lu[i0], lv[i0], lu[i1], lv[i1], n + 1, limMax, 0.0, 0.0, 0.0, 0.0, 0, 0, &counts[i0], &counts[i1]);
        counts[i2] = eval_shallow_scalar_from(kind, pxs[i2], py, lu[i2], lv[i2], lu[i2]*lu[i2], lv[i2]*lv[i2], n + 1, limMax, 0.0, 0.0, 0, 0);
      }
      return;
    }
  }
  if (kind == 1) { counts[0] = -2.0; counts[1] = -2.0; counts[2] = -2.0; counts[3] = -2.0; return; }

  v128_t ouA = uA, ovA = vA, ouB = uB, ovB = vB;
  int period = 16, step = 0;
  if (batch_safe) {
    while (n + 4 <= limMax) {
      v128_t suA = uA, svA = vA, suB = uB, svB = vB;
      SH4S_STEP(uA, vA, dA, cxA); SH4S_STEP(uB, vB, dB, cxB);
      SH4S_STEP(uA, vA, dA, cxA); SH4S_STEP(uB, vB, dB, cxB);
      SH4S_STEP(uA, vA, dA, cxA); SH4S_STEP(uB, vB, dB, cxB);
      v128_t rA, rB;
      {
        v128_t uvA = wasm_f64x2_mul(uA, vA), tA = wasm_f64x2_add(uvA, uvA);
        if (kind == 3) tA = wasm_f64x2_abs(tA); else if (kind == 4) tA = wasm_f64x2_neg(tA);
        vA = wasm_f64x2_add(tA, cy); uA = wasm_f64x2_add(dA, cxA);
        v128_t u2 = wasm_f64x2_mul(uA, uA), v2 = wasm_f64x2_mul(vA, vA);
        dA = wasm_f64x2_sub(u2, v2); rA = wasm_f64x2_add(u2, v2);
      }
      {
        v128_t uvB = wasm_f64x2_mul(uB, vB), tB = wasm_f64x2_add(uvB, uvB);
        if (kind == 3) tB = wasm_f64x2_abs(tB); else if (kind == 4) tB = wasm_f64x2_neg(tB);
        vB = wasm_f64x2_add(tB, cy); uB = wasm_f64x2_add(dB, cxB);
        v128_t u2 = wasm_f64x2_mul(uB, uB), v2 = wasm_f64x2_mul(vB, vB);
        dB = wasm_f64x2_sub(u2, v2); rB = wasm_f64x2_add(u2, v2);
      }
      v128_t perA = wasm_f64x2_lt(wasm_f64x2_pmax(wasm_f64x2_abs(wasm_f64x2_sub(uA, ouA)), wasm_f64x2_abs(wasm_f64x2_sub(vA, ovA))), veps);
      v128_t perB = wasm_f64x2_lt(wasm_f64x2_pmax(wasm_f64x2_abs(wasm_f64x2_sub(uB, ouB)), wasm_f64x2_abs(wasm_f64x2_sub(vB, ovB))), veps);
      if (__builtin_expect(!wasm_i64x2_all_true(wasm_v128_and(wasm_f64x2_lt(rA, v256), wasm_f64x2_lt(rB, v256))) | wasm_v128_any_true(wasm_v128_or(perA, perB)), 0)) {
        uA = suA; vA = svA; dA = wasm_f64x2_sub(wasm_f64x2_mul(uA, uA), wasm_f64x2_mul(vA, vA));
        uB = suB; vB = svB; dB = wasm_f64x2_sub(wasm_f64x2_mul(uB, uB), wasm_f64x2_mul(vB, vB));
        break;
      }
      n += 4; step += 4;
      if (step == period) { ouA = uA; ovA = vA; ouB = uB; ovB = vB; step = 0; period <<= 1; }
    }
  }
  #undef SH4S_STEP

  for (; n < limMax; n++) {
    v128_t trig;
    {
      v128_t uvA = wasm_f64x2_mul(uA, vA), tA = wasm_f64x2_add(uvA, uvA);
      if (kind == 3) tA = wasm_f64x2_abs(tA); else if (kind == 4) tA = wasm_f64x2_neg(tA);
      vA = wasm_f64x2_add(tA, cy); uA = wasm_f64x2_add(dA, cxA);
      v128_t u2 = wasm_f64x2_mul(uA, uA), v2 = wasm_f64x2_mul(vA, vA);
      dA = wasm_f64x2_sub(u2, v2);
      v128_t rA = wasm_f64x2_add(u2, v2);
      v128_t perA = wasm_f64x2_lt(wasm_f64x2_pmax(wasm_f64x2_abs(wasm_f64x2_sub(uA, ouA)), wasm_f64x2_abs(wasm_f64x2_sub(vA, ovA))), veps);
      trig = wasm_v128_or(wasm_f64x2_ge(rA, v256), perA);
    }
    {
      v128_t uvB = wasm_f64x2_mul(uB, vB), tB = wasm_f64x2_add(uvB, uvB);
      if (kind == 3) tB = wasm_f64x2_abs(tB); else if (kind == 4) tB = wasm_f64x2_neg(tB);
      vB = wasm_f64x2_add(tB, cy); uB = wasm_f64x2_add(dB, cxB);
      v128_t u2 = wasm_f64x2_mul(uB, uB), v2 = wasm_f64x2_mul(vB, vB);
      dB = wasm_f64x2_sub(u2, v2);
      v128_t rB = wasm_f64x2_add(u2, v2);
      v128_t perB = wasm_f64x2_lt(wasm_f64x2_pmax(wasm_f64x2_abs(wasm_f64x2_sub(uB, ouB)), wasm_f64x2_abs(wasm_f64x2_sub(vB, ovB))), veps);
      trig = wasm_v128_or(trig, wasm_v128_or(wasm_f64x2_ge(rB, v256), perB));
    }
    if (__builtin_expect(wasm_v128_any_true(trig), 0)) {
      v128_t rA = wasm_f64x2_add(wasm_f64x2_mul(uA, uA), wasm_f64x2_mul(vA, vA));
      v128_t rB = wasm_f64x2_add(wasm_f64x2_mul(uB, uB), wasm_f64x2_mul(vB, vB));
      v128_t escA = wasm_f64x2_ge(rA, v256), escB = wasm_f64x2_ge(rB, v256);
      v128_t perA = wasm_f64x2_lt(wasm_f64x2_pmax(wasm_f64x2_abs(wasm_f64x2_sub(uA, ouA)), wasm_f64x2_abs(wasm_f64x2_sub(vA, ovA))), veps);
      v128_t perB = wasm_f64x2_lt(wasm_f64x2_pmax(wasm_f64x2_abs(wasm_f64x2_sub(uB, ouB)), wasm_f64x2_abs(wasm_f64x2_sub(vB, ovB))), veps);
      int em = wasm_i64x2_bitmask(escA) | (wasm_i64x2_bitmask(escB) << 2);
      int pm = wasm_i64x2_bitmask(perA) | (wasm_i64x2_bitmask(perB) << 2);
      int done = em | pm;
      if (done == 15) {
        if (em == 15) {
          k_smooth_4(n + 1, rA, rB, counts);
        } else {
          double lr[4] = { wasm_f64x2_extract_lane(rA, 0), wasm_f64x2_extract_lane(rA, 1), wasm_f64x2_extract_lane(rB, 0), wasm_f64x2_extract_lane(rB, 1) };
          for (int i = 0; i < 4; i++) counts[i] = (em & (1 << i)) ? k_smooth(n + 1, lr[i]) : -1.0;
        }
        return;
      }
      double lr[4] = { wasm_f64x2_extract_lane(rA, 0), wasm_f64x2_extract_lane(rA, 1), wasm_f64x2_extract_lane(rB, 0), wasm_f64x2_extract_lane(rB, 1) };
      if (++step == period) { ouA = uA; ovA = vA; ouB = uB; ovB = vB; step = 0; period <<= 1; }
      double lu[4] = { wasm_f64x2_extract_lane(uA, 0), wasm_f64x2_extract_lane(uA, 1), wasm_f64x2_extract_lane(uB, 0), wasm_f64x2_extract_lane(uB, 1) };
      double lv[4] = { wasm_f64x2_extract_lane(vA, 0), wasm_f64x2_extract_lane(vA, 1), wasm_f64x2_extract_lane(vB, 0), wasm_f64x2_extract_lane(vB, 1) };
      double lou[4] = { wasm_f64x2_extract_lane(ouA, 0), wasm_f64x2_extract_lane(ouA, 1), wasm_f64x2_extract_lane(ouB, 0), wasm_f64x2_extract_lane(ouB, 1) };
      double lov[4] = { wasm_f64x2_extract_lane(ovA, 0), wasm_f64x2_extract_lane(ovA, 1), wasm_f64x2_extract_lane(ovB, 0), wasm_f64x2_extract_lane(ovB, 1) };
      int act[4], na = 0;
      for (int i = 0; i < 4; i++) {
        if (done & (1 << i)) counts[i] = (em & (1 << i)) ? k_smooth(n + 1, lr[i]) : -1.0;
        else act[na++] = i;
      }
      if (na == 1) {
        int i0 = act[0];
        counts[i0] = eval_shallow_scalar_from(kind, pxs[i0], py, lu[i0], lv[i0], lu[i0]*lu[i0], lv[i0]*lv[i0], n + 1, limMax, lou[i0], lov[i0], period, step);
      } else if (na == 2) {
        int i0 = act[0], i1 = act[1];
        eval_shallow_pair_from(kind, pxs[i0], pxs[i1], py, lu[i0], lv[i0], lu[i1], lv[i1], n + 1, limMax, lou[i0], lov[i0], lou[i1], lov[i1], period, step, &counts[i0], &counts[i1]);
      } else if (na == 3) {
        int i0 = act[0], i1 = act[1], i2 = act[2];
        eval_shallow_pair_from(kind, pxs[i0], pxs[i1], py, lu[i0], lv[i0], lu[i1], lv[i1], n + 1, limMax, lou[i0], lov[i0], lou[i1], lov[i1], period, step, &counts[i0], &counts[i1]);
        counts[i2] = eval_shallow_scalar_from(kind, pxs[i2], py, lu[i2], lv[i2], lu[i2]*lu[i2], lv[i2]*lv[i2], n + 1, limMax, lou[i2], lov[i2], period, step);
      }
      return;
    }
    if (++step == period) { ouA = uA; ovA = vA; ouB = uB; ovB = vB; step = 0; period <<= 1; }
  }
  counts[0] = -2.0; counts[1] = -2.0; counts[2] = -2.0; counts[3] = -2.0;
}

static __attribute__((noinline)) void eval_shallow_4_from_safe_k0(const double p[4], double py, v128_t uA, v128_t vA, v128_t uB, v128_t vB, int n, int lm, int bs, double c[4]) { eval_shallow_4_from_safe_t(0, p, py, uA, vA, uB, vB, n, lm, bs, c); }
static __attribute__((noinline)) void eval_shallow_4_from_safe_k1(const double p[4], double py, v128_t uA, v128_t vA, v128_t uB, v128_t vB, int n, int lm, int bs, double c[4]) { eval_shallow_4_from_safe_t(1, p, py, uA, vA, uB, vB, n, lm, bs, c); }
static __attribute__((noinline)) void eval_shallow_4_from_safe_k2(const double p[4], double py, v128_t uA, v128_t vA, v128_t uB, v128_t vB, int n, int lm, int bs, double c[4]) { eval_shallow_4_from_safe_t(2, p, py, uA, vA, uB, vB, n, lm, bs, c); }
static __attribute__((noinline)) void eval_shallow_4_from_safe_k3(const double p[4], double py, v128_t uA, v128_t vA, v128_t uB, v128_t vB, int n, int lm, int bs, double c[4]) { eval_shallow_4_from_safe_t(3, p, py, uA, vA, uB, vB, n, lm, bs, c); }
static __attribute__((noinline)) void eval_shallow_4_from_safe_k4(const double p[4], double py, v128_t uA, v128_t vA, v128_t uB, v128_t vB, int n, int lm, int bs, double c[4]) { eval_shallow_4_from_safe_t(4, p, py, uA, vA, uB, vB, n, lm, bs, c); }

// 8-wide zero-spill branchless safe prefix (0..safe_lim) + two 4-wide finishers.
// Zero rollback overhead! Used whenever tile safe_lim >= 4.
static inline __attribute__((always_inline)) void eval_shallow_8_safe_t(
  int kind, const double pxs[8], double py,
  int max_iter, int safe_lim, int batch_safe, double counts[8]
) {
  int limMax = max_iter - 1;
  v128_t uA, vA, uB, vB, uC, vC, uD, vD;
  const v128_t cy = wasm_f64x2_splat(kind == 1 ? 0.156 : (kind == 2 ? 0.6 : py));
  const v128_t cxConst = wasm_f64x2_splat(kind == 1 ? -0.8 : -0.4);
  if (kind == 1 || kind == 2) {
    uA = wasm_v128_load(pxs + 0); uB = wasm_v128_load(pxs + 2);
    uC = wasm_v128_load(pxs + 4); uD = wasm_v128_load(pxs + 6);
    vA = vB = vC = vD = wasm_f64x2_splat(py);
  } else {
    uA = vA = uB = vB = uC = vC = uD = vD = wasm_f64x2_const(0.0, 0.0);
  }

  #define SH8S_STEP(U, V, OFF) do { \
    v128_t _u2 = wasm_f64x2_mul(U, U), _v2 = wasm_f64x2_mul(V, V); \
    v128_t _uv = wasm_f64x2_mul(U, V); \
    v128_t _t = wasm_f64x2_add(_uv, _uv); \
    if (kind == 3) _t = wasm_f64x2_abs(_t); \
    else if (kind == 4) _t = wasm_f64x2_neg(_t); \
    V = wasm_f64x2_add(_t, cy); \
    U = wasm_f64x2_add(wasm_f64x2_sub(_u2, _v2), (kind == 1 || kind == 2) ? cxConst : wasm_v128_load(pxs + (OFF))); \
  } while (0)

  for (int n = 0; n < safe_lim; n++) {
    SH8S_STEP(uA, vA, 0);
    SH8S_STEP(uB, vB, 2);
    SH8S_STEP(uC, vC, 4);
    SH8S_STEP(uD, vD, 6);
  }
  #undef SH8S_STEP

  if (kind == 0) {
    eval_shallow_4_from_safe_k0(pxs, py, uA, vA, uB, vB, safe_lim, limMax, batch_safe, counts);
    eval_shallow_4_from_safe_k0(pxs + 4, py, uC, vC, uD, vD, safe_lim, limMax, batch_safe, counts + 4);
  } else if (kind == 1) {
    eval_shallow_4_from_safe_k1(pxs, py, uA, vA, uB, vB, safe_lim, limMax, batch_safe, counts);
    eval_shallow_4_from_safe_k1(pxs + 4, py, uC, vC, uD, vD, safe_lim, limMax, batch_safe, counts + 4);
  } else if (kind == 2) {
    eval_shallow_4_from_safe_k2(pxs, py, uA, vA, uB, vB, safe_lim, limMax, batch_safe, counts);
    eval_shallow_4_from_safe_k2(pxs + 4, py, uC, vC, uD, vD, safe_lim, limMax, batch_safe, counts + 4);
  } else if (kind == 3) {
    eval_shallow_4_from_safe_k3(pxs, py, uA, vA, uB, vB, safe_lim, limMax, batch_safe, counts);
    eval_shallow_4_from_safe_k3(pxs + 4, py, uC, vC, uD, vD, safe_lim, limMax, batch_safe, counts + 4);
  } else {
    eval_shallow_4_from_safe_k4(pxs, py, uA, vA, uB, vB, safe_lim, limMax, batch_safe, counts);
    eval_shallow_4_from_safe_k4(pxs + 4, py, uC, vC, uD, vD, safe_lim, limMax, batch_safe, counts + 4);
  }
}

static __attribute__((noinline)) void eval_shallow_8_safe_k0(const double p[8], double py, int mi, int sl, int bs, double c[8]) { eval_shallow_8_safe_t(0, p, py, mi, sl, bs, c); }
static __attribute__((noinline)) void eval_shallow_8_safe_k1(const double p[8], double py, int mi, int sl, int bs, double c[8]) { eval_shallow_8_safe_t(1, p, py, mi, sl, bs, c); }
static __attribute__((noinline)) void eval_shallow_8_safe_k2(const double p[8], double py, int mi, int sl, int bs, double c[8]) { eval_shallow_8_safe_t(2, p, py, mi, sl, bs, c); }
static __attribute__((noinline)) void eval_shallow_8_safe_k3(const double p[8], double py, int mi, int sl, int bs, double c[8]) { eval_shallow_8_safe_t(3, p, py, mi, sl, bs, c); }
static __attribute__((noinline)) void eval_shallow_8_safe_k4(const double p[8], double py, int mi, int sl, int bs, double c[8]) { eval_shallow_8_safe_t(4, p, py, mi, sl, bs, c); }

static int compute_shallow_safe_lim(int kind, double cx, double cy, double radius, int max_iter) {
  int limMax = max_iter - 1;
  double u, v, D, dcMax, cr, ci, z;
  if (kind == 1 || kind == 2) {
    u = cx; v = cy; D = radius; dcMax = 0.0;
    cr = (kind == 1) ? -0.8 : -0.4;
    ci = (kind == 1) ? 0.156 : 0.6;
    z = k_sqrt(u * u + v * v);
    if (!(z + D < 15.999)) return 0;
  } else {
    u = 0.0; v = 0.0; D = 0.0; dcMax = radius; z = 0.0;
    cr = cx; ci = cy;
  }
  int safe = 0;
  for (int n = 0; n < limMax; n++) {
    double nD = (2.0 * z + D) * D + dcMax;
    double uv2 = 2.0 * u * v;
    if (kind == 3) uv2 = k_fabs(uv2);
    else if (kind == 4) uv2 = -uv2;
    double nu = u * u - v * v + cr;
    double nv = uv2 + ci;
    double nz = k_sqrt(nu * nu + nv * nv);
    if (!(nz + nD < 15.999)) break;
    u = nu; v = nv; D = nD; z = nz;
    safe++;
  }
  return safe;
}

static void render_escape_full_impl(
  uint8_t* pxs, double* ring, int w, double full_hh, double cx, double cy, double unit, double radius,
  int limit, int max_iter, int kind, const float* pal, int preview,
  const uint32_t* band_desc, int num_bands
) {
  ensure_shade_tables();
  double hw = (double)w * 0.5;
  double dlim = (double)limit;
  int use_tiles = unit < 0.015;
  int safe_lim = compute_shallow_safe_lim(kind, cx, cy, radius, max_iter);
  int batch_safe = (kind == 1 || kind == 2) ? 1 : (k_fabs(cx) + k_fabs(cy) + radius < 16.0);

  int tile_safe_row[128];
  int limMax = max_iter - 1;
  uint8_t* out = pxs;
  for (int bi = 0; bi < num_bands; bi++) {
    int y0 = (int)band_desc[bi * 2 + 0];
    int rows = (int)band_desc[bi * 2 + 1];
    int n_tiles = ((w & ~7) + 31) >> 5;
    if (n_tiles > 128) n_tiles = 128;
    // Count one extra row at each internal edge so slopes are independent of strip scheduling.
    int first = y0 > 0 ? -1 : 0, bottom = y0 + rows == (int)(2 * full_hh);
    for (int ry = first; ry < rows + !bottom; ry++) {
      if (use_tiles && ((ry - first) & 15) == 0) {
        int block_h = rows + !bottom - ry;
        if (block_h > 16) block_h = 16;
        double hy = (double)(block_h - 1) * 0.5;
        double py_mid = cy + ((double)(y0 + ry) + hy - full_hh) * unit;
        for (int ti = 0; ti < n_tiles; ti++) {
          int tx = ti << 5;
          int rem8 = (w - tx) & ~7;
          int tw = rem8 < 32 ? rem8 : 32;
          double hx = (double)(tw - 1) * 0.5;
          double x_mid = cx + ((double)tx + hx - hw) * unit;
          double t_rad = k_hypot2(hx, hy) * unit * 1.000001;
          tile_safe_row[ti] = compute_shallow_safe_lim(kind, x_mid, py_mid, t_rad, max_iter);
        }
      }
      double py = cy + ((double)(y0 + ry) - full_hh) * unit;
      double* dst_row = ring + ((ry + 3) % 3) * w;
      int x = 0;
      if (use_tiles) {
        for (; x + 7 < w; x += 8) {
          int ti = x >> 5;
          int tile_safe = (ti < 128) ? tile_safe_row[ti] : safe_lim;
          double c8[8];
          if (tile_safe >= limMax) {
            c8[0] = c8[1] = c8[2] = c8[3] = c8[4] = c8[5] = c8[6] = c8[7] = -1.0;
          } else if (tile_safe >= 4) {
            double p8[8] = {
              cx + ((double)x - hw) * unit, cx + ((double)(x + 1) - hw) * unit,
              cx + ((double)(x + 2) - hw) * unit, cx + ((double)(x + 3) - hw) * unit,
              cx + ((double)(x + 4) - hw) * unit, cx + ((double)(x + 5) - hw) * unit,
              cx + ((double)(x + 6) - hw) * unit, cx + ((double)(x + 7) - hw) * unit
            };
            switch (kind) {
              case 0: eval_shallow_8_safe_k0(p8, py, max_iter, tile_safe, batch_safe, c8); break;
              case 1: eval_shallow_8_safe_k1(p8, py, max_iter, tile_safe, batch_safe, c8); break;
              case 2: eval_shallow_8_safe_k2(p8, py, max_iter, tile_safe, batch_safe, c8); break;
              case 3: eval_shallow_8_safe_k3(p8, py, max_iter, tile_safe, batch_safe, c8); break;
              default: eval_shallow_8_safe_k4(p8, py, max_iter, tile_safe, batch_safe, c8); break;
            }
          } else {
            double p0 = cx + ((double)x - hw) * unit, p1 = cx + ((double)(x + 1) - hw) * unit;
            double p2 = cx + ((double)(x + 2) - hw) * unit, p3 = cx + ((double)(x + 3) - hw) * unit;
            double p4 = cx + ((double)(x + 4) - hw) * unit, p5 = cx + ((double)(x + 5) - hw) * unit;
            double p6 = cx + ((double)(x + 6) - hw) * unit, p7 = cx + ((double)(x + 7) - hw) * unit;
            switch (kind) {
              case 0: eval_shallow_4_k0(p0, p1, p2, p3, py, max_iter, tile_safe, batch_safe, c8); eval_shallow_4_k0(p4, p5, p6, p7, py, max_iter, tile_safe, batch_safe, c8 + 4); break;
              case 1: eval_shallow_4_k1(p0, p1, p2, p3, py, max_iter, tile_safe, batch_safe, c8); eval_shallow_4_k1(p4, p5, p6, p7, py, max_iter, tile_safe, batch_safe, c8 + 4); break;
              case 2: eval_shallow_4_k2(p0, p1, p2, p3, py, max_iter, tile_safe, batch_safe, c8); eval_shallow_4_k2(p4, p5, p6, p7, py, max_iter, tile_safe, batch_safe, c8 + 4); break;
              case 3: eval_shallow_4_k3(p0, p1, p2, p3, py, max_iter, tile_safe, batch_safe, c8); eval_shallow_4_k3(p4, p5, p6, p7, py, max_iter, tile_safe, batch_safe, c8 + 4); break;
              default: eval_shallow_4_k4(p0, p1, p2, p3, py, max_iter, tile_safe, batch_safe, c8); eval_shallow_4_k4(p4, p5, p6, p7, py, max_iter, tile_safe, batch_safe, c8 + 4); break;
            }
          }
          for (int j = 0; j < 8; j++) dst_row[x + j] = clamp_limit_count(c8[j], dlim);
        }
      }
      for (; x + 3 < w; x += 4) {
        double p0 = cx + ((double)x - hw) * unit, p1 = cx + ((double)(x + 1) - hw) * unit;
        double p2 = cx + ((double)(x + 2) - hw) * unit, p3 = cx + ((double)(x + 3) - hw) * unit;
        double c0[4];
        switch (kind) {
          case 0: eval_shallow_4_k0(p0, p1, p2, p3, py, max_iter, safe_lim, batch_safe, c0); break;
          case 1: eval_shallow_4_k1(p0, p1, p2, p3, py, max_iter, safe_lim, batch_safe, c0); break;
          case 2: eval_shallow_4_k2(p0, p1, p2, p3, py, max_iter, safe_lim, batch_safe, c0); break;
          case 3: eval_shallow_4_k3(p0, p1, p2, p3, py, max_iter, safe_lim, batch_safe, c0); break;
          default: eval_shallow_4_k4(p0, p1, p2, p3, py, max_iter, safe_lim, batch_safe, c0); break;
        }
        for (int j = 0; j < 4; j++) dst_row[x + j] = clamp_limit_count(c0[j], dlim);
      }
      for (; x < w; x++) {
        double cnt = eval_shallow_scalar(kind, cx + ((double)x - hw) * unit, py, max_iter);
        dst_row[x] = clamp_limit_count(cnt, dlim);
      }
      if (ry > 0) {
        int sy = y0 + ry - 1;
        const double* prev = ry > first + 1 ? (ring + ((ry + 1) % 3) * w) : (const double*)0;
        const double* cur = ring + ((ry - 1) % 3) * w;
        uint8_t* row = out + (((ry - 1) * w) << 2);
        if (preview) shade_row_const_wave(row, cur, prev, dst_row, w, sy, pal, 0.0);
        else {
          double spy = cy + ((double)sy - full_hh) * unit;
          shade_row_shallow_wave(row, cur, prev, dst_row, w, sy, pal, cx, hw, spy * 8.0, unit);
        }
      }
    }
    if (bottom && rows > 0) {
      int last = rows - 1, sy = y0 + last;
      const double* prev = last > first ? (ring + ((last + 2) % 3) * w) : (const double*)0;
      const double* cur = ring + (last % 3) * w;
      uint8_t* row = out + ((last * w) << 2);
      if (preview) shade_row_const_wave(row, cur, prev, (const double*)0, w, sy, pal, 0.0);
      else {
        double spy = cy + ((double)sy - full_hh) * unit;
        shade_row_shallow_wave(row, cur, prev, (const double*)0, w, sy, pal, cx, hw, spy * 8.0, unit);
      }
    }
    out += (rows * w) << 2;
  }
}

EXPORT void eval_shallow_escape_points(
  const double* pts, int n_pts, double cx, double cy, double radius,
  int max_iter, int kind, double* out_counts
) {
  int safe_lim = compute_shallow_safe_lim(kind, cx, cy, radius, max_iter);
  int batch_safe = (kind == 1 || kind == 2) ? 1 : (k_fabs(cx) + k_fabs(cy) + radius < 16.0);
  int limMax = max_iter - 1;
  if (safe_lim >= limMax) {
    for (int i = 0; i < n_pts; i++) out_counts[i] = -2.0;
    return;
  }
  int i = 0;
  while (i < n_pts) {
    double py = pts[(i << 1) + 1];
    int run = 1;
    while (i + run < n_pts && run < 8 && pts[((i + run) << 1) + 1] == py) run++;
    if (run == 8 && safe_lim >= 4) {
      double p8[8];
      for (int j = 0; j < 8; j++) p8[j] = pts[(i + j) << 1];
      double c8[8];
      switch (kind) {
        case 0: eval_shallow_8_safe_k0(p8, py, max_iter, safe_lim, batch_safe, c8); break;
        case 1: eval_shallow_8_safe_k1(p8, py, max_iter, safe_lim, batch_safe, c8); break;
        case 2: eval_shallow_8_safe_k2(p8, py, max_iter, safe_lim, batch_safe, c8); break;
        case 3: eval_shallow_8_safe_k3(p8, py, max_iter, safe_lim, batch_safe, c8); break;
        default: eval_shallow_8_safe_k4(p8, py, max_iter, safe_lim, batch_safe, c8); break;
      }
      for (int j = 0; j < 8; j++) out_counts[i + j] = c8[j];
      i += 8;
    } else if (run >= 4) {
      double c4[4];
      double p0 = pts[(i + 0) << 1], p1 = pts[(i + 1) << 1], p2 = pts[(i + 2) << 1], p3 = pts[(i + 3) << 1];
      switch (kind) {
        case 0: eval_shallow_4_k0(p0, p1, p2, p3, py, max_iter, safe_lim, batch_safe, c4); break;
        case 1: eval_shallow_4_k1(p0, p1, p2, p3, py, max_iter, safe_lim, batch_safe, c4); break;
        case 2: eval_shallow_4_k2(p0, p1, p2, p3, py, max_iter, safe_lim, batch_safe, c4); break;
        case 3: eval_shallow_4_k3(p0, p1, p2, p3, py, max_iter, safe_lim, batch_safe, c4); break;
        default: eval_shallow_4_k4(p0, p1, p2, p3, py, max_iter, safe_lim, batch_safe, c4); break;
      }
      for (int j = 0; j < 4; j++) out_counts[i + j] = c4[j];
      i += 4;
    } else {
      for (int j = 0; j < run; j++) {
        out_counts[i + j] = eval_shallow_scalar(kind, pts[(i + j) << 1], py, max_iter);
      }
      i += run;
    }
  }
}

EXPORT void render_escape_full_bands(
  uint8_t* pxs, double* ring, int w, int full_h, double cx, double cy, double unit,
  int limit, int max_iter, int kind, const float* pal, int preview,
  const uint32_t* band_desc, int num_bands
) {
  double radius = k_hypot2((double)w, (double)full_h) * unit * 0.5;
  render_escape_full_impl(pxs, ring, w, (double)full_h * 0.5, cx, cy, unit, radius, limit, max_iter, kind, pal, preview, band_desc, num_bands);
}

EXPORT void render_escape_full(
  uint8_t* pxs, double* ring, int w, int h, double cx, double cy, double unit,
  int limit, int max_iter, int kind, const float* pal, int preview, double origin_y
) {
  uint32_t desc[2] = { 0u, (uint32_t)h };
  double max_dy = k_fabs(origin_y) > k_fabs((double)h - origin_y) ? k_fabs(origin_y) : k_fabs((double)h - origin_y);
  double radius = k_hypot2((double)w * 0.5, max_dy) * unit;
  render_escape_full_impl(pxs, ring, w, origin_y, cx, cy, unit, radius, limit, max_iter, kind, pal, preview, desc, 1);
}

EXPORT void render_escape_preview(
  uint8_t* pxs, double* counts, int w, int h, double cx, double cy, double unit,
  int limit, int max_iter, int kind, const float* pal
) {
  double hw = (double)w * 0.5, hh = (double)h * 0.5;
  double dlim = (double)limit;
  int total = w * h;
  const double sentinel = -3.0;
  for (int i = 0; i < total; i++) counts[i] = sentinel;

  #define EVAL_P(X, Y) clamp_limit_count(eval_shallow_scalar(kind, cx + ((double)(X) - hw) * unit, cy + ((double)(Y) - hh) * unit, max_iter), dlim)

  for (int y0 = 0; y0 < h; y0 += 4) {
    int y1 = y0 + 4 < h ? y0 + 4 : h - 1;
    int yEnd = y0 + 4 < h ? y0 + 4 : h;
    double invDy4 = y1 > y0 ? 1.0 / (double)(y1 - y0) : 0.0;
    for (int x0 = 0; x0 < w; x0 += 4) {
      int x1 = x0 + 4 < w ? x0 + 4 : w - 1;
      int xEnd = x0 + 4 < w ? x0 + 4 : w;
      int i00 = y0 * w + x0, i10 = y0 * w + x1, i01 = y1 * w + x0, i11 = y1 * w + x1;
      double c00 = counts[i00]; if (c00 == sentinel) { c00 = EVAL_P(x0, y0); counts[i00] = c00; }
      double c10 = counts[i10]; if (c10 == sentinel) { c10 = EVAL_P(x1, y0); counts[i10] = c10; }
      double c01 = counts[i01]; if (c01 == sentinel) { c01 = EVAL_P(x0, y1); counts[i01] = c01; }
      double c11 = counts[i11]; if (c11 == sentinel) { c11 = EVAL_P(x1, y1); counts[i11] = c11; }
      if (c00 < 0.0 && c10 < 0.0 && c01 < 0.0 && c11 < 0.0) {
        int xm = (x0 + x1) >> 1, ym = (y0 + y1) >> 1, im = ym * w + xm;
        double cm = counts[im]; if (cm == sentinel) { cm = EVAL_P(xm, ym); counts[im] = cm; }
        if (cm < 0.0) {
          for (int y = y0; y < yEnd; y++) { int row = y * w; for (int x = x0; x < xEnd; x++) counts[row + x] = -1.0; }
          continue;
        }
      } else if (c00 >= 0.0 && c10 >= 0.0 && c01 >= 0.0 && c11 >= 0.0) {
        double mn = c00; if (c10 < mn) mn = c10; if (c01 < mn) mn = c01; if (c11 < mn) mn = c11;
        double mx = c00; if (c10 > mx) mx = c10; if (c01 > mx) mx = c01; if (c11 > mx) mx = c11;
        double tol4 = mn * 0.025 > 2.0 ? mn * 0.025 : 2.0;
        if (mx - mn < tol4) {
          int xm = (x0 + x1) >> 1, ym = (y0 + y1) >> 1, im = ym * w + xm;
          double cm = counts[im]; if (cm == sentinel) { cm = EVAL_P(xm, ym); counts[im] = cm; }
          if (cm >= 0.0 && k_fabs(cm - 0.25 * (c00 + c10 + c01 + c11)) < 0.1) {
            double invDx4 = x1 > x0 ? 1.0 / (double)(x1 - x0) : 0.0;
            for (int y = y0; y < yEnd; y++) {
              double ty = (double)(y - y0) * invDy4;
              double top = c00 + (c01 - c00) * ty;
              double bot = c10 + (c11 - c10) * ty;
              int row = y * w;
              for (int x = x0; x < xEnd; x++) {
                int idx = row + x;
                if (counts[idx] == sentinel) counts[idx] = top + (bot - top) * ((double)(x - x0) * invDx4);
              }
            }
            continue;
          }
        }
      }
      for (int sy = y0; sy < yEnd; sy += 2) {
        int sy1 = sy + 2 < h ? sy + 2 : h - 1;
        int syEnd = sy + 2 < yEnd ? sy + 2 : yEnd;
        double invDy2 = sy1 > sy ? 1.0 / (double)(sy1 - sy) : 0.0;
        for (int sx = x0; sx < xEnd; sx += 2) {
          int sx1 = sx + 2 < w ? sx + 2 : w - 1;
          int sxEnd = sx + 2 < xEnd ? sx + 2 : xEnd;
          int j0 = sy * w + sx, j1 = sy * w + sx1, j2 = sy1 * w + sx, j3 = sy1 * w + sx1;
          double a0 = counts[j0]; if (a0 == sentinel) { a0 = EVAL_P(sx, sy); counts[j0] = a0; }
          double a1 = counts[j1]; if (a1 == sentinel) { a1 = EVAL_P(sx1, sy); counts[j1] = a1; }
          double a2 = counts[j2]; if (a2 == sentinel) { a2 = EVAL_P(sx, sy1); counts[j2] = a2; }
          double a3 = counts[j3]; if (a3 == sentinel) { a3 = EVAL_P(sx1, sy1); counts[j3] = a3; }
          if (a0 < 0.0 && a1 < 0.0 && a2 < 0.0 && a3 < 0.0) {
            for (int y = sy; y < syEnd; y++) { int row = y * w; for (int x = sx; x < sxEnd; x++) counts[row + x] = -1.0; }
          } else if (a0 >= 0.0 && a1 >= 0.0 && a2 >= 0.0 && a3 >= 0.0) {
            double mn = a0; if (a1 < mn) mn = a1; if (a2 < mn) mn = a2; if (a3 < mn) mn = a3;
            double mx = a0; if (a1 > mx) mx = a1; if (a2 > mx) mx = a2; if (a3 > mx) mx = a3;
            double tol2 = mn * 0.03 > 1.1 ? mn * 0.03 : 1.1;
            if (mx - mn < tol2) {
              double invDx2 = sx1 > sx ? 1.0 / (double)(sx1 - sx) : 0.0;
              for (int y = sy; y < syEnd; y++) {
                double ty = (double)(y - sy) * invDy2;
                double top = a0 + (a2 - a0) * ty;
                double bot = a1 + (a3 - a1) * ty;
                int row = y * w;
                for (int x = sx; x < sxEnd; x++) {
                  int idx = row + x;
                  if (counts[idx] == sentinel) counts[idx] = top + (bot - top) * ((double)(x - sx) * invDx2);
                }
              }
            } else {
              for (int y = sy; y < syEnd; y++) {
                int row = y * w;
                for (int x = sx; x < sxEnd; x++) {
                  int idx = row + x;
                  if (counts[idx] == sentinel) counts[idx] = EVAL_P(x, y);
                }
              }
            }
          } else {
            for (int y = sy; y < syEnd; y++) {
              int row = y * w;
              for (int x = sx; x < sxEnd; x++) {
                int idx = row + x;
                if (counts[idx] == sentinel) counts[idx] = EVAL_P(x, y);
              }
            }
          }
        }
      }
    }
  }
  #undef EVAL_P
  shade_counts_bl(pxs, counts, w, h, 0, pal, cx, cy, unit, hh, 1, 0, 0.0);
}

// ---------- Shallow Newton (4-wide SIMD128 Full & Adaptive Preview) ----------

static inline int eval_newton_scalar_from(double u, double v, int n) {
  return deep_newton_scalar_direct(u, v, n, 256);
}

static inline void eval_newton_4(double px0, double px1, double px2, double px3, double py, int out[4]) {
  // A single zero reference starts directly in the scaled Newton phase.
  static const double origin[6] = {0};
  eval_deep_newton_4(px0, px1, px2, px3, py, origin, 1, 256, out);
}

EXPORT void render_newton_full(
  uint8_t* pxs, int w, int h, double cx, double cy, double unit, const float* nTbl
) {
  double hw = (double)w * 0.5, hh = (double)h * 0.5;
  uint32_t s = 14739u ^ 0x9e3779b9u;
  int sinStep = unit < 0.015 ? 4 : 1;

  for (int y = 0; y < h; y++) {
    double py = cy + ((double)y - hh) * unit;
    double py8 = py * 8.0;
    uint8_t* row = pxs + ((y * w) << 2);
    if (sinStep == 4) {
      double px0 = cx - hw * unit;
      double w0 = 3.0 * k_sin(px0 * 7.0 + k_sin(py8 + px0));
      int x = 0;
      for (; x + 3 < w; x += 4) {
        double px1 = cx + ((double)(x + 4) - hw) * unit;
        double w1 = 3.0 * k_sin(px1 * 7.0 + k_sin(py8 + px1));
        double dw = (w1 - w0) * 0.25;
        int cs[4];
        eval_newton_4(
          cx + ((double)x - hw) * unit,
          cx + ((double)(x + 1) - hw) * unit,
          cx + ((double)(x + 2) - hw) * unit,
          cx + ((double)(x + 3) - hw) * unit,
          py, cs
        );
        double wave = w0;
        for (int j = 0; j < 4; j++, wave += dw) {
          s = xorshift32(s);
          double base = 7.0 + ((double)(s & 1023u) * 0.009765625 - 5.0) + wave;
          const float* nc = nTbl + (cs[j] << 2);
          uint8_t* dst = row + ((x + j) << 2);
          dst[0] = clamp_u8(base + (double)nc[0]);
          dst[1] = clamp_u8(base + 3.0 + (double)nc[1]);
          dst[2] = clamp_u8(base + 10.0 + (double)nc[2]);
          dst[3] = 255;
        }
        w0 = w1;
      }
      if (x < w) {
        int rem = w - x;
        double px1 = cx + ((double)w - hw) * unit;
        double w1 = 3.0 * k_sin(px1 * 7.0 + k_sin(py8 + px1));
        double dw = (w1 - w0) / (double)rem;
        double wave = w0;
        for (; x < w; x++, wave += dw) {
          int c = eval_newton_scalar_from(cx + ((double)x - hw) * unit, py, 0);
          s = xorshift32(s);
          double base = 7.0 + ((double)(s & 1023u) * 0.009765625 - 5.0) + wave;
          const float* nc = nTbl + (c << 2);
          uint8_t* dst = row + (x << 2);
          dst[0] = clamp_u8(base + (double)nc[0]);
          dst[1] = clamp_u8(base + 3.0 + (double)nc[1]);
          dst[2] = clamp_u8(base + 10.0 + (double)nc[2]);
          dst[3] = 255;
        }
      }
    } else {
      int x = 0;
      for (; x + 3 < w; x += 4) {
        double p0 = cx + ((double)x - hw) * unit;
        double p1 = cx + ((double)(x + 1) - hw) * unit;
        double p2 = cx + ((double)(x + 2) - hw) * unit;
        double p3 = cx + ((double)(x + 3) - hw) * unit;
        int cs[4];
        eval_newton_4(p0, p1, p2, p3, py, cs);
        double ps[4] = { p0, p1, p2, p3 };
        for (int j = 0; j < 4; j++) {
          double wave = 3.0 * k_sin(ps[j] * 7.0 + k_sin(py8 + ps[j]));
          s = xorshift32(s);
          double base = 7.0 + ((double)(s & 1023u) * 0.009765625 - 5.0) + wave;
          const float* nc = nTbl + (cs[j] << 2);
          uint8_t* dst = row + ((x + j) << 2);
          dst[0] = clamp_u8(base + (double)nc[0]);
          dst[1] = clamp_u8(base + 3.0 + (double)nc[1]);
          dst[2] = clamp_u8(base + 10.0 + (double)nc[2]);
          dst[3] = 255;
        }
      }
      for (; x < w; x++) {
        double pxc = cx + ((double)x - hw) * unit;
        int c = eval_newton_scalar_from(pxc, py, 0);
        double wave = 3.0 * k_sin(pxc * 7.0 + k_sin(py8 + pxc));
        s = xorshift32(s);
        double base = 7.0 + ((double)(s & 1023u) * 0.009765625 - 5.0) + wave;
        const float* nc = nTbl + (c << 2);
        uint8_t* dst = row + (x << 2);
        dst[0] = clamp_u8(base + (double)nc[0]);
        dst[1] = clamp_u8(base + 3.0 + (double)nc[1]);
        dst[2] = clamp_u8(base + 10.0 + (double)nc[2]);
        dst[3] = 255;
      }
    }
  }
}

EXPORT void render_newton_preview(
  uint8_t* pxs, int16_t* buf, int w, int h, double cx, double cy, double unit, const float* nTbl
) {
  double hw = (double)w * 0.5, hh = (double)h * 0.5;
  int total = w * h;
  for (int i = 0; i < total; i++) buf[i] = -1;

  for (int y0 = 0; y0 < h; y0 += 4) {
    int y1 = y0 + 4 < h ? y0 + 4 : h - 1;
    int yEnd = y0 + 4 < h ? y0 + 4 : h;
    for (int x0 = 0; x0 < w; x0 += 4) {
      int x1 = x0 + 4 < w ? x0 + 4 : w - 1;
      int xEnd = x0 + 4 < w ? x0 + 4 : w;
      int i00 = y0 * w + x0, i10 = y0 * w + x1, i01 = y1 * w + x0, i11 = y1 * w + x1;
      int16_t c00 = buf[i00]; if (c00 < 0) { c00 = (int16_t)eval_newton_scalar_from(cx + (x0 - hw) * unit, cy + (y0 - hh) * unit, 0); buf[i00] = c00; }
      int16_t c10 = buf[i10]; if (c10 < 0) { c10 = (int16_t)eval_newton_scalar_from(cx + (x1 - hw) * unit, cy + (y0 - hh) * unit, 0); buf[i10] = c10; }
      int16_t c01 = buf[i01]; if (c01 < 0) { c01 = (int16_t)eval_newton_scalar_from(cx + (x0 - hw) * unit, cy + (y1 - hh) * unit, 0); buf[i01] = c01; }
      int16_t c11 = buf[i11]; if (c11 < 0) { c11 = (int16_t)eval_newton_scalar_from(cx + (x1 - hw) * unit, cy + (y1 - hh) * unit, 0); buf[i11] = c11; }
      if (c00 == c10 && c00 == c01 && c00 == c11) {
        int xm = (x0 + x1) >> 1, ym = (y0 + y1) >> 1, im = ym * w + xm;
        int16_t cm = buf[im]; if (cm < 0) { cm = (int16_t)eval_newton_scalar_from(cx + (xm - hw) * unit, cy + (ym - hh) * unit, 0); buf[im] = cm; }
        if (cm == c00) {
          for (int y = y0; y < yEnd; y++) { int row = y * w; for (int x = x0; x < xEnd; x++) buf[row + x] = c00; }
          continue;
        }
      }
      for (int sy = y0; sy < yEnd; sy += 2) {
        int sy1 = sy + 2 < h ? sy + 2 : h - 1;
        int syEnd = sy + 2 < yEnd ? sy + 2 : yEnd;
        for (int sx = x0; sx < xEnd; sx += 2) {
          int sx1 = sx + 2 < w ? sx + 2 : w - 1;
          int sxEnd = sx + 2 < xEnd ? sx + 2 : xEnd;
          int j0 = sy * w + sx, j1 = sy * w + sx1, j2 = sy1 * w + sx, j3 = sy1 * w + sx1;
          int16_t a0 = buf[j0]; if (a0 < 0) { a0 = (int16_t)eval_newton_scalar_from(cx + (sx - hw) * unit, cy + (sy - hh) * unit, 0); buf[j0] = a0; }
          int16_t a1 = buf[j1]; if (a1 < 0) { a1 = (int16_t)eval_newton_scalar_from(cx + (sx1 - hw) * unit, cy + (sy - hh) * unit, 0); buf[j1] = a1; }
          int16_t a2 = buf[j2]; if (a2 < 0) { a2 = (int16_t)eval_newton_scalar_from(cx + (sx - hw) * unit, cy + (sy1 - hh) * unit, 0); buf[j2] = a2; }
          int16_t a3 = buf[j3]; if (a3 < 0) { a3 = (int16_t)eval_newton_scalar_from(cx + (sx1 - hw) * unit, cy + (sy1 - hh) * unit, 0); buf[j3] = a3; }
          if (a0 == a1 && a0 == a2 && a0 == a3) {
            for (int y = sy; y < syEnd; y++) { int row = y * w; for (int x = sx; x < sxEnd; x++) buf[row + x] = a0; }
          } else {
            for (int y = sy; y < syEnd; y++) {
              double py = cy + (y - hh) * unit;
              int row = y * w;
              for (int x = sx; x < sxEnd; x++) {
                if (buf[row + x] < 0) buf[row + x] = (int16_t)eval_newton_scalar_from(cx + (x - hw) * unit, py, 0);
              }
            }
          }
        }
      }
    }
  }

  uint32_t s = 14739u ^ 0x9e3779b9u;
  for (int i = 0; i < total; i++) {
    s = xorshift32(s);
    double base = 7.0 + ((double)(s & 1023u) * 0.009765625 - 5.0);
    const float* nc = nTbl + (buf[i] << 2);
    uint8_t* dst = pxs + (i << 2);
    dst[0] = clamp_u8(base + (double)nc[0]);
    dst[1] = clamp_u8(base + 3.0 + (double)nc[1]);
    dst[2] = clamp_u8(base + 10.0 + (double)nc[2]);
    dst[3] = 255;
  }
}

// ---------- Geometry / IFS Helpers (fillBg, applyHits, IFS Chaos Sampling) ----------

EXPORT void fill_bg(uint8_t* pxs, int w, int h, double cx, double cy, double unit, int preview) {
  uint32_t s = 14739u ^ 0x9e3779b9u;
  if (preview) {
    int n = w * h;
    for (int i = 0; i < n; i++) {
      s = xorshift32(s);
      double base = 7.0 + ((double)(s & 1023u) * 0.009765625 - 5.0);
      uint8_t* dst = pxs + (i << 2);
      dst[0] = clamp_u8(base);
      dst[1] = clamp_u8(base + 3.0);
      dst[2] = clamp_u8(base + 10.0);
      dst[3] = 255;
    }
    return;
  }
  double hw = (double)w * 0.5, hh = (double)h * 0.5;
  int sinStep = unit < 0.015 ? 4 : 1;
  double invStep = 1.0 / (double)sinStep;
  for (int y = 0; y < h; y++) {
    double py = cy + ((double)y - hh) * unit, py8 = py * 8.0;
    uint8_t* row = pxs + ((y * w) << 2);
    if (sinStep == 1) {
      for (int x = 0; x < w; x++) {
        double px = cx + ((double)x - hw) * unit;
        s = xorshift32(s);
        double base = 7.0 + ((double)(s & 1023u) * 0.009765625 - 5.0) + 3.0 * k_sin(px * 7.0 + k_sin(py8 + px));
        uint8_t* dst = row + (x << 2);
        dst[0] = clamp_u8(base);
        dst[1] = clamp_u8(base + 3.0);
        dst[2] = clamp_u8(base + 10.0);
        dst[3] = 255;
      }
    } else {
      double px0 = cx - hw * unit;
      double w0 = 3.0 * k_sin(px0 * 7.0 + k_sin(py8 + px0));
      for (int x = 0; x < w; ) {
        int nx = x + sinStep < w ? x + sinStep : w;
        double px1 = cx + ((double)nx - hw) * unit;
        double w1 = 3.0 * k_sin(px1 * 7.0 + k_sin(py8 + px1));
        double dw = (w1 - w0) * (nx - x == sinStep ? invStep : 1.0 / (double)(nx - x));
        double wave = w0;
        for (; x < nx; x++, wave += dw) {
          s = xorshift32(s);
          double base = 7.0 + ((double)(s & 1023u) * 0.009765625 - 5.0) + wave;
          uint8_t* dst = row + (x << 2);
          dst[0] = clamp_u8(base);
          dst[1] = clamp_u8(base + 3.0);
          dst[2] = clamp_u8(base + 10.0);
          dst[3] = 255;
        }
        w0 = w1;
      }
    }
  }
}

EXPORT void apply_hits(
  uint8_t* pxs, const float* hits, int n,
  const float* lutR, const float* lutG, const float* lutB
) {
  for (int i = 0; i < n; i++) {
    float hi = hits[i];
    if (hi == 0.0f) continue;
    double glow = k_log1p((double)hi) * 0.34;
    if (glow > 1.0) glow = 1.0;
    int ci = (int)(450.0 + 570.0 * glow);
    uint8_t* dst = pxs + (i << 2);
    dst[0] = clamp_u8((double)dst[0] + (double)lutR[ci] * glow);
    dst[1] = clamp_u8((double)dst[1] + (double)lutG[ci] * glow);
    dst[2] = clamp_u8((double)dst[2] + (double)lutB[ci] * glow);
  }
}

// Sample deepGeometry leaves (fern or sierpinski) into float hits[w*h].
// leaves layout: 7 doubles per leaf: [a, b, e, c, d, f, count].
EXPORT void sample_deep_ifs(
  float* hits, int w, int h, int is_fern,
  const double* leaves, int num_leaves
) {
  uint32_t seed = 29173u;
  double x = 0.0, y = 0.0;
  float str = is_fern ? 0.7f : 0.3f;
  double dw = (double)w, dh = (double)h;
  for (int li = 0; li < num_leaves; li++) {
    const double* lf = leaves + li * 7;
    double a = lf[0], b = lf[1], e = lf[2], c = lf[3], d = lf[4], f = lf[5];
    int count = (int)lf[6];
    if (is_fern) {
      for (int i = 0; i < count; i++) {
        seed = xorshift32(seed);
        double t = (double)seed * (1.0 / 4294967296.0);
        double nx, ny;
        if (t < 0.01)      { nx = 0.0; ny = 0.16 * y; }
        else if (t < 0.86) { nx = 0.85 * x + 0.04 * y; ny = -0.04 * x + 0.85 * y + 1.6; }
        else if (t < 0.93) { nx = 0.20 * x - 0.26 * y; ny = 0.23 * x + 0.22 * y + 1.6; }
        else               { nx = -0.15 * x + 0.28 * y; ny = 0.26 * x + 0.24 * y + 0.44; }
        x = nx; y = ny;
        double fx = a * x + b * y + e;
        double fy = c * x + d * y + f;
        if (fx >= 0.0 && fx < dw && fy >= 0.0 && fy < dh) {
          hits[(int)fy * w + (int)fx] += str;
        }
      }
    } else {
      for (int i = 0; i < count; i++) {
        seed = xorshift32(seed);
        double t = (double)seed * (1.0 / 4294967296.0);
        int idx = (int)(t * 3.0);
        if (idx == 0)      { x = 0.5 * x - 0.68; y = 0.5 * y + 0.56; }
        else if (idx == 1) { x = 0.5 * x + 0.68; y = 0.5 * y + 0.56; }
        else               { x = 0.5 * x;        y = 0.5 * y - 0.62; }
        double fx = a * x + b * y + e;
        double fy = c * x + d * y + f;
        if (fx >= 0.0 && fx < dw && fy >= 0.0 && fy < dh) {
          hits[(int)fy * w + (int)fx] += str;
        }
      }
    }
  }
}

// Shallow Sierpinski leaf sampling: 4 doubles per leaf [sx, lx, ly, steps]
EXPORT void sample_sierpinski_shallow(
  float* hits, int w, int h, float str, const double* leaves, int num_leaves
) {
  uint32_t s = 29173u ^ 0x9e3779b9u;
  double x = 0.0, y = 0.0;
  for (int i = 0; i < 24; i++) {
    s = xorshift32(s);
    x = x * 0.5 + (s < 1431655765u ? -0.68 : (s < 2863311531u ? 0.68 : 0.0));
    y = y * 0.5 + (s < 2863311531u ? 0.56 : -0.62);
  }
  double dw = (double)w, dh = (double)h;
  for (int li = 0; li < num_leaves; li++) {
    const double* lf = leaves + (li << 2);
    double sx = lf[0], lx = lf[1], ly = lf[2];
    int steps = (int)lf[3];
    for (int step = 0; step < steps; step++) {
      s = xorshift32(s);
      if (s < 1431655765u)      { x = x * 0.5 - 0.68; y = y * 0.5 + 0.56; }
      else if (s < 2863311531u) { x = x * 0.5 + 0.68; y = y * 0.5 + 0.56; }
      else                      { x = x * 0.5;        y = y * 0.5 - 0.62; }
      double fx = x * sx + lx, fy = y * sx + ly;
      if (fx >= 0.0 && fx < dw && fy >= 0.0 && fy < dh) {
        hits[(int)fy * w + (int)fx] += str;
      }
    }
  }
}

// Shallow Fern leaf sampling: 7 doubles per leaf [a, b, e, c, d, f, steps]
EXPORT void sample_fern_shallow(
  float* hits, int w, int h, float str, const double* leaves, int num_leaves
) {
  uint32_t s = 29173u ^ 0x9e3779b9u;
  double x = 0.0, y = 0.0;
  for (int i = 0; i < 24; i++) {
    s = xorshift32(s);
    double old = x;
    if (s < 3693671875u) {
      if (s >= 42949673u) { x = 0.85 * x + 0.04 * y; y = -0.04 * old + 0.85 * y + 1.6; }
      else                { x = 0.0; y *= 0.16; }
    } else if (s < 3994319585u) { x = 0.2 * x - 0.26 * y; y = 0.23 * old + 0.22 * y + 1.6; }
    else                        { x = -0.15 * x + 0.28 * y; y = 0.26 * old + 0.24 * y + 0.44; }
  }
  double dw = (double)w, dh = (double)h;
  for (int li = 0; li < num_leaves; li++) {
    const double* lf = leaves + li * 7;
    double a = lf[0], b = lf[1], e = lf[2], c = lf[3], d = lf[4], f = lf[5];
    int steps = (int)lf[6];
    for (int step = 0; step < steps; step++) {
      s = xorshift32(s);
      double old = x;
      if (s < 3693671875u) {
        if (s >= 42949673u) { x = 0.85 * x + 0.04 * y; y = -0.04 * old + 0.85 * y + 1.6; }
        else                { x = 0.0; y *= 0.16; }
      } else if (s < 3994319585u) { x = 0.2 * x - 0.26 * y; y = 0.23 * old + 0.22 * y + 1.6; }
      else                        { x = -0.15 * x + 0.28 * y; y = 0.26 * old + 0.24 * y + 0.44; }
      double fx = a * x + b * y + e, fy = c * x + d * y + f;
      if (fx >= 0.0 && fx < dw && fy >= 0.0 && fy < dh) {
        hits[(int)fy * w + (int)fx] += str;
      }
    }
  }
}
