// Igual que descifrar() de cifrado.ts, para navegadores sin crypto.subtle como el del Kobo.
// Se incrusta tal cual en la página: solo ES5, sin import ni export.

var sha256 = (function () {
  var K = []
  var INICIAL = []
  for (var n = 2; K.length < 64; n++) {
    var primo = true
    for (var d = 2; d * d <= n; d++) if (n % d === 0) primo = false
    if (!primo) continue
    if (INICIAL.length < 8) INICIAL.push(((Math.pow(n, 1 / 2) % 1) * 4294967296) | 0)
    K.push(((Math.pow(n, 1 / 3) % 1) * 4294967296) | 0)
  }
  K = new Int32Array(K)
  var W = new Int32Array(64)

  /** Mezcla en `estado` un bloque de 16 palabras */
  function comprimir(estado, bloque) {
    var i, x, y, t1, t2
    for (i = 0; i < 16; i++) W[i] = bloque[i]
    for (; i < 64; i++) {
      x = W[i - 15]
      y = W[i - 2]
      x = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)
      y = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10)
      W[i] = (W[i - 16] + x + W[i - 7] + y) | 0
    }
    var a = estado[0]
    var b = estado[1]
    var c = estado[2]
    var d = estado[3]
    var e = estado[4]
    var f = estado[5]
    var g = estado[6]
    var h = estado[7]
    for (i = 0; i < 64; i++) {
      x = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))
      t1 = (h + x + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0
      y = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))
      t2 = (y + ((a & b) ^ (a & c) ^ (b & c))) | 0
      h = g
      g = f
      f = e
      e = (d + t1) | 0
      d = c
      c = b
      b = a
      a = (t1 + t2) | 0
    }
    estado[0] = (estado[0] + a) | 0
    estado[1] = (estado[1] + b) | 0
    estado[2] = (estado[2] + c) | 0
    estado[3] = (estado[3] + d) | 0
    estado[4] = (estado[4] + e) | 0
    estado[5] = (estado[5] + f) | 0
    estado[6] = (estado[6] + g) | 0
    estado[7] = (estado[7] + h) | 0
  }

  /** Termina el hash de `bytes`. Si `previo` ya lleva un bloque de 64 bytes procesado, continúa desde él. */
  function resumir(bytes, previo) {
    var estado = new Int32Array(previo || INICIAL)
    var total = Math.ceil((bytes.length + 9) / 64) * 16
    var palabras = new Int32Array(total)
    for (var i = 0; i < bytes.length; i++) palabras[i >> 2] |= bytes[i] << (24 - (i % 4) * 8)
    palabras[i >> 2] |= 0x80 << (24 - (i % 4) * 8)
    palabras[total - 1] = (bytes.length + (previo ? 64 : 0)) * 8
    for (i = 0; i < total; i += 16) comprimir(estado, palabras.subarray(i, i + 16))
    return estado
  }

  return { INICIAL: INICIAL, comprimir: comprimir, resumir: resumir }
})()

function palabrasABytes(palabras) {
  var bytes = []
  for (var i = 0; i < palabras.length * 4; i++) bytes.push((palabras[i >> 2] >>> (24 - (i % 4) * 8)) & 255)
  return bytes
}

function textoABytes(binario) {
  var bytes = []
  for (var i = 0; i < binario.length; i++) bytes.push(binario.charCodeAt(i))
  return bytes
}

/** PBKDF2-HMAC-SHA256 de 32 bytes, a trozos para no bloquear el lector */
function derivarClave(contrasena, sal, iteraciones, alAvanzar, alTerminar) {
  if (contrasena.length > 64) contrasena = palabrasABytes(sha256.resumir(contrasena))

  function mitad(relleno) {
    var bloque = new Int32Array(16)
    for (var i = 0; i < 64; i++) bloque[i >> 2] |= ((contrasena[i] || 0) ^ relleno) << (24 - (i % 4) * 8)
    var estado = new Int32Array(sha256.INICIAL)
    sha256.comprimir(estado, bloque)
    return estado
  }
  var interior = mitad(0x36)
  var exterior = mitad(0x5c)

  var primero = sha256.resumir(palabrasABytes(sha256.resumir(sal.concat([0, 0, 0, 1]), interior)), exterior)
  var clave = new Int32Array(primero)
  var estado = new Int32Array(8)
  // Cada vuelta resume 32 bytes tras un bloque de 64: el relleno es siempre el mismo
  var bloque = new Int32Array(16)
  bloque.set(primero)
  bloque[8] = 0x80 << 24
  bloque[15] = 96 * 8

  var hechas = 1
  function seguir() {
    var limite = new Date().getTime() + 400
    while (hechas < iteraciones && new Date().getTime() < limite) {
      for (var n = Math.min(500, iteraciones - hechas); n > 0; n--) {
        estado.set(interior)
        sha256.comprimir(estado, bloque)
        bloque.set(estado)
        estado.set(exterior)
        sha256.comprimir(estado, bloque)
        bloque.set(estado)
        for (var i = 0; i < 8; i++) clave[i] ^= estado[i]
        hechas++
      }
    }
    if (hechas >= iteraciones) return alTerminar(palabrasABytes(clave))
    alAvanzar(hechas / iteraciones)
    setTimeout(seguir, 10)
  }
  setTimeout(seguir, 10)
}

/** Devuelve una función que cifra bloques de 16 bytes con AES-256 */
function crearAes(clave) {
  var S = []
  var p = 1
  var q = 1
  do {
    p = (p ^ (p << 1) ^ (p & 0x80 ? 0x11b : 0)) & 255
    q ^= q << 1
    q ^= q << 2
    q ^= q << 4
    q &= 255
    if (q & 0x80) q ^= 9
    var r = q | (q << 8)
    S[p] = (q ^ (r >> 7) ^ (r >> 6) ^ (r >> 5) ^ (r >> 4) ^ 0x63) & 255
  } while (p !== 1)
  S[0] = 0x63

  function doble(x) {
    return ((x << 1) ^ (x & 0x80 ? 0x11b : 0)) & 255
  }

  var rondas = clave.slice()
  var constante = 1
  for (var i = 32; i < 240; i += 4) {
    var t = rondas.slice(i - 4, i)
    if (i % 32 === 0) {
      t = [S[t[1]] ^ constante, S[t[2]], S[t[3]], S[t[0]]]
      constante = doble(constante)
    } else if (i % 32 === 16) {
      t = [S[t[0]], S[t[1]], S[t[2]], S[t[3]]]
    }
    for (var j = 0; j < 4; j++) rondas.push(rondas[i - 32 + j] ^ t[j])
  }

  return function (entrada) {
    var s = []
    var i
    for (i = 0; i < 16; i++) s[i] = entrada[i] ^ rondas[i]
    for (var ronda = 1; ronda <= 14; ronda++) {
      var m = []
      for (i = 0; i < 16; i++) m[i] = S[s[(i + 4 * (i % 4)) % 16]]
      if (ronda < 14) {
        for (var c = 0; c < 16; c += 4) {
          var a = m.slice(c, c + 4)
          var todo = a[0] ^ a[1] ^ a[2] ^ a[3]
          for (i = 0; i < 4; i++) m[c + i] = a[i] ^ todo ^ doble(a[i] ^ a[(i + 1) % 4])
        }
      }
      for (i = 0; i < 16; i++) s[i] = m[i] ^ rondas[ronda * 16 + i]
    }
    return s
  }
}

/** Llama a alTerminar con las credenciales, o con undefined si el usuario o la contraseña no son correctos */
function descifrarSobre(sobre, usuario, contrasena, alAvanzar, alTerminar) {
  if (contrasena.normalize) contrasena = contrasena.normalize('NFC')
  var material = usuario.trim().toLowerCase() + '\0' + contrasena
  var bytes = textoABytes(unescape(encodeURIComponent(material)))
  derivarClave(bytes, textoABytes(atob(sobre.sal)), sobre.iteraciones, alAvanzar, function (clave) {
    // AES-GCM es AES en modo contador más una etiqueta final de 16 bytes. No hace falta comprobarla:
    // el sobre llega en la misma página que este código, y con una clave errónea no sale JSON válido.
    var cifrar = crearAes(clave)
    var datos = textoABytes(atob(sobre.datos)).slice(0, -16)
    var iv = textoABytes(atob(sobre.iv))
    var plano = ''
    var flujo
    for (var i = 0; i < datos.length; i++) {
      var n = (i >> 4) + 2
      if (i % 16 === 0) flujo = cifrar(iv.concat([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]))
      plano += String.fromCharCode(datos[i] ^ flujo[i % 16])
    }
    var credenciales
    try {
      credenciales = JSON.parse(decodeURIComponent(escape(plano)))
    } catch (e) {
      credenciales = undefined
    }
    alTerminar(credenciales)
  })
}
