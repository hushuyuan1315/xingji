// 星迹自研最小 3D 数学库（替代 Three.js 的 Vector3/Matrix4/Euler，零依赖）
// 仅实现 space.js 所需的接口，列主序矩阵与 Three.js 保持数值一致。
export class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this }
  copy(v) { return this.set(v.x, v.y, v.z) }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this }
  lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z }
  length() { return Math.sqrt(this.lengthSq()) }
  normalize() { const l = this.length(); return l ? this.multiplyScalar(1 / l) : this.set(0, 0, 0) }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z) }
  randomDirection() {
    const u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u)
    return this.set(r * Math.cos(t), r * Math.sin(t), u)
  }
  applyMatrix4(m) {
    const {x, y, z} = this, e = m.elements
    const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15])
    return this.set(
      (e[0] * x + e[4] * y + e[8] * z + e[12]) * w,
      (e[1] * x + e[5] * y + e[9] * z + e[13]) * w,
      (e[2] * x + e[6] * y + e[10] * z + e[14]) * w,
    )
  }
}
export class Euler {
  constructor(x = 0, y = 0, z = 0, order = 'XYZ') { this.x = x; this.y = y; this.z = z; this.order = order }
}
export class Matrix4 {
  constructor() { this.elements = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) }
  makeRotationFromEuler(euler) {
    const te = this.elements
    const a = Math.cos(euler.x), b = Math.sin(euler.x)
    const c = Math.cos(euler.y), d = Math.sin(euler.y)
    const e = Math.cos(euler.z), f = Math.sin(euler.z)
    const ae = a * e, af = a * f, be = b * e, bf = b * f
    te[0] = c * e; te[4] = -c * f; te[8] = d; te[12] = 0
    te[1] = af + be * d; te[5] = ae - bf * d; te[9] = -b * c; te[13] = 0
    te[2] = bf - ae * d; te[6] = be + af * d; te[10] = a * c; te[14] = 0
    te[3] = 0; te[7] = 0; te[11] = 0; te[15] = 1
    return this
  }
}
