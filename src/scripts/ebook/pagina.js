// Se incrusta tal cual en /ebook/ después de descifrar.js: solo ES5, sin import ni export.
;(function () {
  // La misma sesión que usa la librería normal
  var CLAVE_SESION = 'libreria:sesion'

  function $(id) {
    return document.getElementById(id)
  }
  var sobre = JSON.parse($('datos-sobre').textContent)
  var titulos = JSON.parse($('datos-titulos').textContent)
  var sesion

  function avisar(texto) {
    $('aviso').textContent = texto
  }

  function mostrar(id) {
    $('entrada').style.display = id === 'entrada' ? '' : 'none'
    $('libros').style.display = id === 'libros' ? '' : 'none'
  }

  function leerSesion() {
    try {
      return JSON.parse(localStorage.getItem(CLAVE_SESION) || sessionStorage.getItem(CLAVE_SESION))
    } catch (e) {
      return null
    }
  }

  function guardarSesion() {
    try {
      localStorage.setItem(CLAVE_SESION, JSON.stringify(sesion))
    } catch (e) {
      // Sin almacenamiento, la sesión dura lo que la página abierta
    }
  }

  function salir(mensaje) {
    sesion = null
    try {
      localStorage.removeItem(CLAVE_SESION)
      sessionStorage.removeItem(CLAVE_SESION)
    } catch (e) {
      // No había nada guardado
    }
    $('lista').innerHTML = ''
    mostrar('entrada')
    avisar(mensaje)
  }

  function pedirArchivos(alTerminar) {
    var actual = sesion
    var peticion = new XMLHttpRequest()
    peticion.open('GET', 'https://api.github.com/repos/' + actual.repo + '/contents/libros', true)
    peticion.setRequestHeader('Accept', 'application/vnd.github+json')
    peticion.setRequestHeader('Authorization', 'Bearer ' + actual.token)
    peticion.onreadystatechange = function () {
      if (peticion.readyState !== 4 || sesion !== actual) return
      if (peticion.status === 401) return salir('La sesión ha caducado. Vuelve a entrar.')
      if (peticion.status !== 200) {
        return avisar('No se ha podido conectar con la librería (error ' + peticion.status + '). Comprueba la wifi y recarga la página.')
      }
      alTerminar(JSON.parse(peticion.responseText))
    }
    peticion.send()
  }

  // Los enlaces de GitHub a archivos privados caducan enseguida: se pide uno nuevo en cada descarga
  function descargar(nombre, titulo) {
    avisar('Preparando ' + titulo + '…')
    pedirArchivos(function (archivos) {
      for (var i = 0; i < archivos.length; i++) {
        if (archivos[i].name !== nombre) continue
        avisar('Descargando ' + titulo + '…')
        location.href = archivos[i].download_url
        return
      }
      avisar('Ese libro ya no está en la librería. Recarga la página.')
    })
  }

  function crearFila(libro) {
    var enlace = document.createElement('a')
    enlace.href = '#'
    enlace.textContent = libro.titulo
    enlace.onclick = function () {
      descargar(libro.nombre, libro.titulo)
      return false
    }
    var fila = document.createElement('li')
    fila.appendChild(enlace)
    fila.appendChild(document.createTextNode(' (' + (libro.tamano / 1048576).toFixed(1).replace('.', ',') + ' MB)'))
    return fila
  }

  function listar() {
    mostrar('libros')
    avisar('Cargando libros…')
    pedirArchivos(function (archivos) {
      var libros = []
      for (var i = 0; i < archivos.length; i++) {
        var nombre = archivos[i].name
        // Un libro subido después del último despliegue aún no tiene título: sale con el nombre del archivo
        if (/\.epub$/i.test(nombre)) libros.push({ nombre: nombre, titulo: titulos[nombre] || nombre, tamano: archivos[i].size })
      }
      libros.sort(function (a, b) {
        return a.titulo.localeCompare(b.titulo)
      })
      $('lista').innerHTML = ''
      for (i = 0; i < libros.length; i++) $('lista').appendChild(crearFila(libros[i]))
      avisar(libros.length ? '' : 'Aún no hay libros.')
    })
  }

  $('entrada').onsubmit = function () {
    var boton = $('entrar')
    if (boton.disabled) return false
    boton.disabled = true
    avisar('Entrando… Puede tardar unos minutos. No cierres la página.')
    var ultimo = 0
    descifrarSobre(
      sobre,
      $('usuario').value,
      $('contrasena').value,
      function (avance) {
        // De 5 en 5: cada cambio obliga a refrescar la tinta electrónica
        var porcentaje = Math.floor(avance * 20) * 5
        if (porcentaje === ultimo) return
        ultimo = porcentaje
        avisar('Entrando… ' + porcentaje + ' %. No cierres la página.')
      },
      function (credenciales) {
        boton.disabled = false
        if (!credenciales) return avisar('El usuario o la contraseña no son correctos.')
        $('contrasena').value = ''
        sesion = credenciales
        guardarSesion()
        listar()
      }
    )
    return false
  }

  $('ver').onclick = function () {
    $('contrasena').type = $('ver').checked ? 'text' : 'password'
  }

  $('salir').onclick = function () {
    salir('')
    return false
  }

  if (!sobre) return avisar('La entrada todavía no está configurada.')
  sesion = leerSesion()
  if (sesion) listar()
  else mostrar('entrada')
})()
