/* IEEE double arithmetic mirrors warp-mesh.js; do not enable fast-math or FMA. */
#define CAPACITY 512
static double source[CAPACITY * 2], destination[CAPACITY * 2];
static double lengths[CAPACITY], vx[CAPACITY], vy[CAPACITY], angles[CAPACITY];
static double result[2];
__attribute__((import_module("env"), import_name("halfAngle")))
extern double half_angle(double cross, double dot);
__attribute__((export_name("source"))) unsigned source_address(void) { return (unsigned)source; }
__attribute__((export_name("destination"))) unsigned destination_address(void) { return (unsigned)destination; }
__attribute__((export_name("result"))) unsigned result_address(void) { return (unsigned)result; }
__attribute__((export_name("map"))) void map(unsigned count, double x, double y) {
    if (count > CAPACITY) __builtin_trap();
    double sum = 0, wx = 0, wy = 0;
    for (unsigned i = 0; i < count; ++i) {
        vx[i] = source[i * 2] - x;
        vy[i] = source[i * 2 + 1] - y;
        lengths[i] = __builtin_sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
        if (lengths[i] < 1e-8) {
            result[0] = destination[i * 2]; result[1] = destination[i * 2 + 1]; return;
        }
    }
    for (unsigned i = 0; i < count; ++i) {
        const unsigned j = i + 1 == count ? 0 : i + 1;
        const double cross = vx[i] * vy[j] - vx[j] * vy[i];
        const double dot = vx[i] * vx[j] + vy[i] * vy[j];
        const double denominator = lengths[i] * lengths[j] + dot;
        angles[i] = __builtin_fabs(denominator) > 1e-10 ? cross / denominator : half_angle(cross, dot);
    }
    for (unsigned i = 0; i < count; ++i) {
        const unsigned previous = i == 0 ? count - 1 : i - 1;
        const double weight = (angles[previous] + angles[i]) / lengths[i];
        sum += weight;
        wx += weight * destination[i * 2];
        wy += weight * destination[i * 2 + 1];
    }
    result[0] = sum == 0 ? wx : wx / sum;
    result[1] = sum == 0 ? wy : wy / sum;
}
