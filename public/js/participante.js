/**
 * Portal del participante: sesión, catálogo de tours, inscripción y reservas.
 * Todo el contenido que llega de la API se inserta con .text() (nunca como HTML).
 */
$(function () {
  'use strict';

  const IMAGEN_CATALOGO = {
    Arquitectura: 'catalog-one',
    Historia: 'catalog-one',
    Naturaleza: 'catalog-two',
    'Astronomía': 'catalog-three',
  };
  const IMAGEN_MINIATURA = {
    Arquitectura: 'thumb-temple',
    Historia: 'thumb-temple',
    Naturaleza: 'thumb-cenote',
    'Astronomía': 'thumb-night',
  };
  const DIAS = ['DOMINGO', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];

  const estado = {
    participante: null,
    zona: 'America/Mexico_City',
    /** @type {Map<string, any>} */
    tours: new Map(),
    filtro: { categoria: '', q: '' },
    tourSeleccionado: null,
    peticionCatalogo: 0,
    recorrido: null,
    visor: {
      idZona: 1,
      indice: 0,
      modo: 'foto',
      narrando: false,
      inicializado: false,
      hallazgosRegistrados: new Set(),
    },
  };

  /**
   * Catálogo multimedia real por zona arqueológica de Chichén Itzá.
   * Cada zona tiene múltiples vistas fotográficas navegables al hacer clic,
   * hotspots interactivos y un recorrido en Video 360° embebido.
   */
  const VIDEO_CHICHEN_360 = 'https://www.youtube.com/embed/zJCrrTk-dLQ?autoplay=1&rel=0';

  const ESCENAS_ZONA = {
    1: {
      nombre: 'El Castillo',
      videoUrl: VIDEO_CHICHEN_360,
      videoTitulo: 'Inside Chichén Itzá — Recorrido 360° (National Geographic)',
      vistas: [
        {
          imagen: 'https://images.unsplash.com/photo-1676381514993-7a9885e81b11?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixlib=rb-4.1.0&q=88&w=1600',
          etiqueta: 'Templo de Kukulcán',
          categoria: 'ARQUITECTURA SAGRADA',
          titulo: 'Templo de Kukulcán (El Castillo)',
          texto: 'La pirámide cuenta con 91 escalones por cada uno de sus cuatro lados más la plataforma superior: exactamente 365 escalones, uno por cada día del año solar.',
          pie: 'Haz clic en la imagen o en las miniaturas para cambiar de ángulo.',
          puntos: 50,
        },
        {
          imagen: 'https://upload.wikimedia.org/wikipedia/commons/c/ca/Chichen_Itza_%272010_07.jpg',
          etiqueta: 'La serpiente emplumada',
          categoria: 'SÍMBOLO SAGRADO',
          titulo: 'Cabeza de Kukulcán en la escalinata norte',
          texto: 'En cada equinoccio de primavera y otoño, siete triángulos de luz solar proyectados sobre la alfarda forman el cuerpo ondulante de Kukulcán descendiendo hacia esta cabeza tallada en piedra.',
          pie: 'Detalle de la base norte de la pirámide. Haz clic para continuar al observatorio.',
          puntos: 75,
        },
        {
          imagen: 'https://upload.wikimedia.org/wikipedia/commons/9/90/Chichen_Itza%2C_Observatory_El_Caracol_-_panoramio.jpg',
          etiqueta: 'Orientación astronómica',
          categoria: 'ASTRONOMÍA MAYA',
          titulo: 'Observatorio El Caracol y alineación celeste',
          texto: 'Los edificios de la Gran Nivelación funcionan como un calendario de piedra. Desde El Caracol, los astrónomos mayas registraban los ciclos de Venus y los solsticios con precisión asombrosa.',
          pie: 'Vista del observatorio circular. Haz clic para volver a la panorámica de El Castillo.',
          puntos: 60,
        },
      ],
    },
    2: {
      nombre: 'Gran Juego de Pelota',
      videoUrl: VIDEO_CHICHEN_360,
      videoTitulo: 'Recorrido 360° — Gran Juego de Pelota de Chichén Itzá',
      vistas: [
        {
          imagen: 'https://upload.wikimedia.org/wikipedia/commons/b/b7/Great_Ball_Court_Chichen_Itza_03_2011_1425.jpg',
          etiqueta: 'Cancha ceremonial',
          categoria: 'RITUAL MESOAMERICANO',
          titulo: 'El Gran Juego de Pelota (Pok ta Pok)',
          texto: 'Con 168 metros de longitud, es la cancha más grande de Mesoamérica. Su diseño acústico permite escuchar un susurro de un extremo al otro con total claridad.',
          pie: 'Haz clic en la imagen para acercarte a los relieves tallados en los muros.',
          puntos: 60,
        },
        {
          imagen: 'https://upload.wikimedia.org/wikipedia/commons/7/78/Warriors_relief_carving_Great_Ball_Court_Chichen_Chichen_Itza_03_2011_1425.jpg',
          etiqueta: 'Relieves de los jugadores',
          categoria: 'ICONOGRAFÍA MAYA',
          titulo: 'Relieves ceremoniales en el muro inferior',
          texto: 'Los paneles esculpidos muestran procesiones de jugadores ataviados con protectores de cadera y penachos, narrando el profundo significado cosmológico del juego.',
          pie: 'Detalle escultórico del muro. Haz clic para ver la perspectiva general del recinto.',
          puntos: 75,
        },
        {
          imagen: 'https://images.unsplash.com/photo-1668536842498-a3e78b98af72?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixlib=rb-4.1.0&q=85&w=1400',
          etiqueta: 'Conexión con la Gran Nivelación',
          categoria: 'URBANISMO MAYA',
          titulo: 'Eje visual hacia el Templo de Kukulcán',
          texto: 'La cancha se integra directamente a la gran plaza ceremonial, vinculando los rituales deportivos con los ciclos agrícolas y la autoridad de la ciudad.',
          pie: 'Perspectiva hacia la plaza principal. Haz clic para volver a la cancha.',
          puntos: 50,
        },
      ],
    },
    3: {
      nombre: 'Templo de los Guerreros',
      videoUrl: VIDEO_CHICHEN_360,
      videoTitulo: 'Recorrido 360° — Templo de los Guerreros y Mil Columnas',
      vistas: [
        {
          imagen: 'https://upload.wikimedia.org/wikipedia/commons/d/d8/Temple_of_Warriors_Chichen_Itza_Yucatan_2023.jpg',
          etiqueta: 'Fachada y Chac Mool',
          categoria: 'ARQUITECTURA MONUMENTAL',
          titulo: 'Templo de los Guerreros',
          texto: 'Este templo escalonado combina tradición maya y tolteca. En su cima descansa la célebre escultura de Chac Mool, flanqueada por serpientes emplumadas que sostienen el dintel.',
          pie: 'Haz clic en la imagen para explorar el bosque de las Mil Columnas.',
          puntos: 60,
        },
        {
          imagen: 'https://images.unsplash.com/photo-1711234383890-b00b08d3538c?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixlib=rb-4.1.0&q=80&w=1400',
          etiqueta: 'Grupo de las Mil Columnas',
          categoria: 'COMPLEJO CEREMONIAL',
          titulo: 'Plaza de las Mil Columnas',
          texto: 'Cientos de columnas talladas sostenían vastos techos de madera y estuco donde se realizaban reuniones, mercados rituales y asambleas de guerreros.',
          pie: 'Haz clic para contemplar la vista hacia el horizonte de Chichén Itzá.',
          puntos: 70,
        },
        {
          imagen: 'https://images.unsplash.com/photo-1668536842498-a3e78b98af72?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixlib=rb-4.1.0&q=85&w=1400',
          etiqueta: 'Vista de la acrópolis',
          categoria: 'HISTORIA',
          titulo: 'Horizonte arquitectónico de la ciudad',
          texto: 'Desde los niveles superiores del Templo de los Guerreros se domina toda la Gran Nivelación, evidenciando la planificación monumental del periodo Posclásico.',
          pie: 'Haz clic para regresar a la fachada principal del templo.',
          puntos: 50,
        },
      ],
    },
    4: {
      nombre: 'Cenote Sagrado',
      videoUrl: VIDEO_CHICHEN_360,
      videoTitulo: 'Recorrido 360° — Cenote Sagrado de Chichén Itzá',
      vistas: [
        {
          imagen: 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/2d/Sacred_Cenote_Chichen_Itza_02.JPG/1280px-Sacred_Cenote_Chichen_Itza_02.JPG',
          etiqueta: 'Espejo de agua sagrado',
          categoria: 'NATURALEZA Y COSMOVISIÓN',
          titulo: 'El Cenote Sagrado (Dzonot)',
          texto: 'Con 60 metros de diámetro y paredes de roca caliza de 22 metros, el Cenote Sagrado era considerado un portal hacia el inframundo y santuario de Chaac, dios de la lluvia.',
          pie: 'Haz clic en la imagen para explorar el entorno selvático de Yucatán.',
          puntos: 65,
        },
        {
          imagen: 'https://images.unsplash.com/photo-1567855613099-5d5bf3b8457c?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixlib=rb-4.1.0&q=80&w=1400',
          etiqueta: 'Selva y aguas subterráneas',
          categoria: 'ECOSISTEMA KÁRSTICO',
          titulo: 'Red de ríos subterráneos de Yucatán',
          texto: 'Los cenotes se conectan a través de cavernas inundadas bajo la península. En sus profundidades se hallaron ofrendas de jade, oro, copal y cerámica provenientes de toda Mesoamérica.',
          pie: 'Haz clic para volver al mirador principal del Cenote Sagrado.',
          puntos: 75,
        },
      ],
    },
  };

  const $catalogo = $('#catalogo');
  const $reservas = $('#mis-reservas');
  const $form = $('#form-inscripcion');

  // ── Utilidades de presentación ──────────────────────────────────────────

  /** Fecha calendario (AAAA-MM-DD) de un instante en la zona horaria del usuario. */
  function diaCalendario(fecha) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: estado.zona }).format(fecha);
  }

  /** @param {string} iso */
  function describirFecha(iso) {
    const fecha = new Date(iso);
    const hora = new Intl.DateTimeFormat('es-MX', {
      timeZone: estado.zona,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(fecha);
    const dias = Math.round((Date.parse(diaCalendario(fecha)) - Date.parse(diaCalendario(new Date()))) / 86400000);
    let dia;
    if (dias === 0) dia = 'HOY';
    else if (dias === 1) dia = 'MAÑANA';
    else if (dias > 1 && dias < 7) {
      const indice = new Date(diaCalendario(fecha) + 'T12:00:00Z').getUTCDay();
      dia = DIAS[indice];
    } else {
      dia = new Intl.DateTimeFormat('es-MX', { timeZone: estado.zona, day: 'numeric', month: 'short' })
        .format(fecha)
        .replace('.', '')
        .toUpperCase();
    }
    return { dia: dia, hora: hora };
  }

  /** @param {number} n */
  function romano(n) {
    const tabla = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
    let r = '';
    for (const [valor, letra] of tabla) {
      while (n >= valor) {
        r += letra;
        n -= valor;
      }
    }
    return r || 'I';
  }

  /** @param {string} titulo */
  function inicialesDe(titulo) {
    return titulo
      .split(/\s+/)
      .filter(function (p) {
        return p.length > 3;
      })
      .slice(0, 2)
      .map(function (p) {
        return p[0].toUpperCase();
      })
      .join('');
  }

  /** @param {JQuery} $raiz @param {string} campo @param {string} texto */
  function campo($raiz, nombre, texto) {
    $raiz.find('[data-campo="' + nombre + '"]').text(texto);
  }

  // ── Cuenta ─────────────────────────────────────────────────────────────

  function pintarCuenta(p) {
    const horaLocal = Number(
      new Intl.DateTimeFormat('es-MX', { timeZone: estado.zona, hour: 'numeric', hourCycle: 'h23' }).format(new Date()),
    );
    const saludo = horaLocal < 12 ? 'BUENOS DÍAS' : horaLocal < 19 ? 'BUENAS TARDES' : 'BUENAS NOCHES';
    const perfil = p.tipo === 'GUIA' ? 'Guía' : 'Explorador';

    $('[data-cuenta="iniciales"]').text(p.avatar.iniciales);
    $('[data-cuenta="nombre"]').text(p.nombre + ' ' + p.apellido);
    $('[data-cuenta="nivel"]').text(perfil + ' nivel ' + p.nivel);
    $('[data-cuenta="nivel-romano"]').text(romano(p.nivel));
    $('[data-cuenta="nivel-corto"]').text('NIVEL ' + p.nivel);
    $('[data-cuenta="puntos"]').text(p.puntos.toLocaleString('es-MX') + ' puntos acumulados');
    $('[data-cuenta="puntos-total"]').text(p.puntos.toLocaleString('es-MX') + ' puntos');
    $('[data-cuenta="saludo"]').text(saludo + ', ' + p.nombre.toUpperCase());
    $('[data-cuenta="bienvenida"]').text('Bienvenido, ' + p.nombre);
    $('[data-cuenta-valor]').each(function () {
      $(this).val(p[$(this).data('cuentaValor')]);
    });
    const $formPerfil = $('#form-perfil');
    $formPerfil.find('[name="subtitulosActivos"]').prop('checked', Boolean(p.subtitulosActivos));
    $formPerfil.find('[name="descripcionImagenes"]').prop('checked', Boolean(p.descripcionImagenes));
    if (p.avatar && p.avatar.colorHex) {
      $formPerfil.find('[name="colorHex"][value="' + p.avatar.colorHex.toUpperCase() + '"]').prop('checked', true);
    }
  }

  // ── Catálogo ───────────────────────────────────────────────────────────

  /** Configura el botón de inscripción según el estado del tour para este usuario. */
  function estadoBoton($boton, tour) {
    $boton.removeClass('is-enrolled').removeAttr('aria-disabled tabindex');
    if (tour.inscrito) {
      $boton.addClass('is-enrolled').attr({ 'aria-disabled': 'true', tabindex: '-1' }).text('Inscrito ✓');
    } else if (tour.lugaresDisponibles <= 0) {
      $boton.attr({ 'aria-disabled': 'true', tabindex: '-1' }).text('Sin lugares');
    } else {
      $boton.text('Inscribirme');
    }
  }

  function tarjetaTour(tour) {
    const $t = $($('#tpl-tour').prop('content')).children().first().clone();
    const fecha = describirFecha(tour.fechaHora);
    const etiqueta =
      tour.estado === 'EN_VIVO'
        ? 'EN VIVO'
        : tour.lugaresDisponibles <= 0
          ? 'AGOTADO'
          : tour.lugaresDisponibles <= 3
            ? 'ÚLTIMOS LUGARES'
            : 'PRÓXIMO';

    $t.attr('data-id', tour.idTour);
    $t.find('.catalog-image').addClass(IMAGEN_CATALOGO[tour.categoria] || 'catalog-one');
    campo($t, 'etiqueta', etiqueta);
    campo($t, 'categoria', tour.categoria.toUpperCase() + ' · ' + tour.duracionMin + ' MIN');
    campo($t, 'titulo', tour.titulo);
    campo($t, 'descripcion', tour.descripcion);
    if (tour.guia) {
      campo($t, 'guia-iniciales', tour.guia.iniciales);
      campo($t, 'guia-nombre', tour.guia.nombre);
      campo($t, 'guia-especialidad', tour.guia.especialidad);
      campo($t, 'calificacion', tour.guia.calificacionPromedio ? tour.guia.calificacionPromedio.toFixed(1) + ' ★' : 'Nuevo');
    } else {
      campo($t, 'guia-iniciales', '—');
      campo($t, 'guia-nombre', 'Recorrido autoguiado');
      campo($t, 'guia-especialidad', 'Sin guía asignado');
      campo($t, 'calificacion', '');
    }
    campo($t, 'dia', tour.estado === 'EN_VIVO' ? 'EN VIVO' : fecha.dia);
    campo($t, 'hora', fecha.hora);
    campo($t, 'lugares', tour.lugaresDisponibles + (tour.lugaresDisponibles === 1 ? ' disponible' : ' disponibles'));
    estadoBoton($t.find('[data-accion="inscribir"]').attr('data-id', tour.idTour), tour);
    return $t;
  }

  function cargarCatalogo() {
    const peticion = ++estado.peticionCatalogo;
    $catalogo.attr('aria-busy', 'true');
    const query = {};
    if (estado.filtro.categoria) query.categoria = estado.filtro.categoria;
    if (estado.filtro.q) query.q = estado.filtro.q;

    return RutaApi.get('/api/tours', query)
      .then(function (r) {
        if (peticion !== estado.peticionCatalogo) return; // llegó una respuesta más reciente
        estado.tours = new Map(
          r.tours.map(function (t) {
            return [t.idTour, t];
          }),
        );
        $catalogo.empty();
        if (r.tours.length === 0) {
          $catalogo.append($('<p class="catalog-empty">').text('No encontramos tours con esos filtros.'));
        } else {
          $catalogo.append(r.tours.map(tarjetaTour));
        }
      })
      .catch(function (error) {
        if (error.status === 401) return window.location.replace('/');
        $catalogo.empty().append($('<p class="catalog-empty">').text(error.message));
      })
      .finally(function () {
        if (peticion === estado.peticionCatalogo) $catalogo.removeAttr('aria-busy');
      });
  }

  $('.tour-filters').on('click', 'button', function () {
    const $b = $(this);
    $b.addClass('active').attr('aria-pressed', 'true').siblings().removeClass('active').attr('aria-pressed', 'false');
    estado.filtro.categoria = String($b.data('categoria') || '');
    cargarCatalogo();
  });

  let temporizadorBusqueda = null;
  $('#buscar-tours').on('input', function () {
    const texto = String($(this).val()).trim();
    clearTimeout(temporizadorBusqueda);
    temporizadorBusqueda = setTimeout(function () {
      estado.filtro.q = texto;
      cargarCatalogo();
    }, 300);
  });

  // ── Reservas e Historial ───────────────────────────────────────────────

  function pintarHistorial(completadas) {
    const $lista = $('#lista-historial').empty();
    if (completadas.length === 0) {
      $lista.append($('<p class="featured-empty">').text('Aún no has completado recorridos.'));
      return;
    }
    const colores = ['', 'green', 'gold', 'dark'];
    completadas.forEach(function (i, idx) {
      const f = new Date(i.tour.fechaHora);
      const dia = String(f.getUTCDate()).padStart(2, '0');
      const mes = new Intl.DateTimeFormat('es-MX', { month: 'short', timeZone: estado.zona })
        .format(f)
        .replace('.', '')
        .toUpperCase();
      const anio = f.getUTCFullYear();

      const $art = $('<article>');
      $art.append(
        $('<div class="history-date">').append($('<b>').text(dia), $('<span>').text(mes + ' ' + anio)),
      );
      $art.append(
        $('<div class="history-icon">').addClass(colores[idx % colores.length]).text(inicialesDe(i.tour.titulo) || 'RS'),
      );
      $art.append(
        $('<div>').append(
          $('<small>').text(i.tour.categoria.toUpperCase() + ' · ' + i.tour.duracionMin + ' MIN'),
          $('<h3>').text(i.tour.titulo),
          $('<p>').text(
            (i.modalidad === 'CON_GUIA' ? 'Con guía' : 'Sin guía') + ' · ' + i.minutosExplorados + ' min explorados',
          ),
        ),
      );
      $art.append($('<span class="completed">').text('COMPLETADO'));

      const $valorar = $('<div class="rating-box">');
      const $sel = $('<select aria-label="Calificación del tour">');
      [5, 4, 3, 2, 1].forEach(function (n) {
        $sel.append($('<option>').val(String(n)).text(n + ' ★'));
      });
      const $btn = $('<button type="button" data-accion="valorar">')
        .attr('data-tour-id', i.tour.idTour)
        .text('Valorar');
      $valorar.append($sel, $btn);
      $art.append($valorar);
      $lista.append($art);
    });
  }

  function cargarReservas() {
    return RutaApi.get('/api/me/inscripciones')
      .then(function (r) {
        const proximas = r.inscripciones.filter(function (i) {
          return i.tour.estado !== 'COMPLETADO';
        });
        const completadas = r.inscripciones.filter(function (i) {
          return i.tour.estado === 'COMPLETADO';
        });
        pintarHistorial(completadas);

        $reservas.empty();
        if (proximas.length === 0) {
          $reservas.append(
            $('<p class="featured-empty">')
              .text('Aún no tienes reservas. ')
              .append($('<label for="portal-tours">').text('Explora el catálogo →')),
          );
          return;
        }
        $reservas.append(
          proximas.map(function (i) {
            const $r = $($('#tpl-reserva').prop('content')).children().first().clone();
            const fecha = describirFecha(i.tour.fechaHora);
            $r.find('.tour-thumb').addClass(IMAGEN_MINIATURA[i.tour.categoria] || 'thumb-temple');
            campo($r, 'categoria', i.tour.categoria.toUpperCase());
            campo($r, 'duracion', i.tour.duracionMin + ' min');
            campo($r, 'titulo', i.tour.titulo);
            campo(
              $r,
              'detalle',
              (i.modalidad === 'CON_GUIA' ? 'Con guía' : 'Sin guía') + ' · ' + (i.idioma === 'es' ? 'Español' : 'English'),
            );
            campo(
              $r,
              'fecha',
              i.tour.estado === 'EN_VIVO' ? 'En vivo ahora' : 'Próximo: ' + fecha.dia.toLowerCase() + ', ' + fecha.hora,
            );
            return $r;
          }),
        );
      })
      .catch(function (error) {
        if (error.status === 401) return window.location.replace('/');
        $reservas.empty().append($('<p class="featured-empty">').text(error.message));
      });
  }

  // ── Estadísticas y Valoraciones ────────────────────────────────────────

  function cargarEstadisticas() {
    return RutaApi.get('/api/me/estadisticas')
      .then(function (r) {
        const e = r.estadisticas;
        $('[data-estadistica="toursCompletados"]').text(String(e.toursCompletados));
        $('[data-estadistica="totalHallazgos"]').text(String(e.totalHallazgos));
        $('[data-estadistica="horasExploradas"]').text(String(e.horasExploradas));
        $('[data-estadistica="horas-texto"]').text(e.horasExploradas + ' h exploradas');
        $('[data-estadistica="valoracionPromedio"]').text(
          e.valoracionPromedio > 0 ? e.valoracionPromedio.toFixed(1) : '—',
        );
        $('[data-estadistica="resenas-texto"]').text(
          e.totalResenas + (e.totalResenas === 1 ? ' reseña' : ' reseñas'),
        );
      })
      .catch(function (error) {
        if (error.status === 401) window.location.replace('/');
      });
  }

  $('#lista-historial').on('click', '[data-accion="valorar"]', function () {
    const $btn = $(this);
    const $box = $btn.closest('.rating-box');
    const idTour = $btn.attr('data-tour-id');
    const puntuacion = Number($box.find('select').val());
    $btn.prop('disabled', true).text('Enviando…');

    RutaApi.post('/api/tours/' + encodeURIComponent(idTour) + '/valoracion', { puntuacion: puntuacion })
      .then(function () {
        $box.empty().append($('<small class="rating-done">').text('Valorado con ' + puntuacion + ' ★'));
        cargarEstadisticas();
      })
      .catch(function (error) {
        if (error.code === 'YA_VALORADO') {
          $box.empty().append($('<small class="rating-done">').text('Ya valoraste este tour ✓'));
        } else {
          $btn.prop('disabled', false).text('Valorar');
          window.alert(error.message);
        }
      });
  });

  // ── Perfil personal (PATCH /api/auth/me) ───────────────────────────────

  const $formPerfil = $('#form-perfil');
  $formPerfil.on('submit', function (evento) {
    evento.preventDefault();
    RutaApi.limpiarErrores($formPerfil);
    const $status = $formPerfil.find('.profile-status').prop('hidden', true).text('');
    const $btn = $formPerfil.find('button[type="submit"]').prop('disabled', true).text('Guardando…');

    const payload = {
      nombre: $formPerfil.find('[name="nombre"]').val(),
      apellido: $formPerfil.find('[name="apellido"]').val(),
      idioma: $formPerfil.find('[name="idioma"]').val(),
      zonaHoraria: $formPerfil.find('[name="zonaHoraria"]').val(),
      subtitulosActivos: $formPerfil.find('[name="subtitulosActivos"]').is(':checked'),
      descripcionImagenes: $formPerfil.find('[name="descripcionImagenes"]').is(':checked'),
    };
    const color = $formPerfil.find('[name="colorHex"]:checked').val();
    if (color) payload.colorHex = String(color);

    RutaApi.patch('/api/auth/me', payload)
      .then(function (r) {
        estado.participante = r.participante;
        estado.zona = r.participante.zonaHoraria || estado.zona;
        pintarCuenta(r.participante);
        $status.text('Cambios guardados correctamente.').prop('hidden', false);
      })
      .catch(function (error) {
        if (error.status === 401) return window.location.replace('/');
        RutaApi.mostrarError($formPerfil, error);
      })
      .finally(function () {
        $btn.prop('disabled', false).text('Guardar cambios');
      });
  });

  // ── Modal de inscripción ───────────────────────────────────────────────

  function mensajeEstado(tipo, titulo, detalle) {
    const $p = $form.find('.permission').removeClass('is-error is-success');
    if (tipo) $p.addClass(tipo);
    campo($form, 'estado-titulo', titulo);
    campo($form, 'estado-detalle', detalle);
  }

  function prepararModal(tour) {
    estado.tourSeleccionado = tour;
    RutaApi.limpiarErrores($form);
    const fecha = describirFecha(tour.fechaHora);

    campo($form, 'iniciales', inicialesDe(tour.titulo));
    campo($form, 'categoria', tour.categoria.toUpperCase() + ' · ' + tour.duracionMin + ' MIN');
    campo($form, 'titulo', tour.titulo);
    campo(
      $form,
      'detalle',
      (tour.estado === 'EN_VIVO' ? 'En vivo' : fecha.dia.charAt(0) + fecha.dia.slice(1).toLowerCase()) +
        ' · ' + fecha.hora + ' · ' + (tour.guia ? 'Guía: ' + tour.guia.nombre : 'Autoguiado'),
    );

    $form.find('[name="idioma"]').val(estado.participante.idioma || tour.idiomaBase);
    const $conGuia = $form.find('[name="modalidad"] option[value="CON_GUIA"]');
    $conGuia.prop('disabled', !tour.guia);
    $form.find('[name="modalidad"]').val(tour.guia ? 'CON_GUIA' : 'SIN_GUIA');
    $form.find('[name="recordatorioActivo"]').prop('checked', true);

    const $enviar = $form.find('button[type="submit"]').text('Confirmar inscripción');
    if (tour.lugaresDisponibles > 0) {
      $enviar.prop('disabled', false);
      mensajeEstado(
        null,
        'Tu lugar está disponible',
        (tour.lugaresDisponibles === 1 ? 'Queda 1 lugar.' : 'Quedan ' + tour.lugaresDisponibles + ' lugares.') +
          ' Al confirmar, el tour aparecerá en tu pantalla de inicio.',
      );
    } else {
      $enviar.prop('disabled', true);
      mensajeEstado('is-error', 'Sin lugares disponibles', 'Este tour ya alcanzó su capacidad.');
    }
  }

  $catalogo.on('click', '[data-accion="inscribir"]', function (evento) {
    const tour = estado.tours.get($(this).data('id'));
    if (!tour || tour.inscrito || tour.lugaresDisponibles <= 0) {
      evento.preventDefault();
      return;
    }
    prepararModal(tour); // el enlace abre el modal con :target (#inscripcion-tour)
  });

  function alCambiarFragmento() {
    if (window.location.hash !== '#inscripcion-tour') return;
    if (!estado.tourSeleccionado) {
      window.location.hash = ''; // sin tour elegido no hay nada que mostrar en el modal
      return;
    }
    setTimeout(function () {
      $form.find('[name="idioma"]').trigger('focus');
    }, 0);
  }
  $(window).on('hashchange', alCambiarFragmento);

  $form.on('submit', function (evento) {
    evento.preventDefault();
    const tour = estado.tourSeleccionado;
    if (!tour) return;
    RutaApi.limpiarErrores($form);
    const $enviar = $form.find('button[type="submit"]').prop('disabled', true).text('Confirmando…');

    RutaApi.post('/api/tours/' + encodeURIComponent(tour.idTour) + '/inscripciones', {
      idioma: $form.find('[name="idioma"]').val(),
      modalidad: $form.find('[name="modalidad"]').val(),
      recordatorioActivo: $form.find('[name="recordatorioActivo"]').is(':checked'),
    })
      .then(function () {
        const fecha = describirFecha(tour.fechaHora);
        $enviar.text('Inscrito ✓');
        mensajeEstado(
          'is-success',
          '¡Inscripción confirmada!',
          'Te esperamos ' + fecha.dia.toLowerCase() + ' a las ' + fecha.hora + '. Ya aparece en tu inicio.',
        );
        estado.tourSeleccionado = null;
        cargarCatalogo();
        cargarReservas();
        setTimeout(function () {
          if (window.location.hash === '#inscripcion-tour') window.location.hash = '';
        }, 1600);
      })
      .catch(function (error) {
        if (error.status === 401) return window.location.replace('/');
        $enviar.prop('disabled', false).text('Confirmar inscripción');
        if (error.field) {
          RutaApi.mostrarError($form, error);
        } else {
          mensajeEstado('is-error', 'No pudimos completar tu inscripción', error.message);
          if (error.code === 'TOUR_LLENO' || error.code === 'YA_INSCRITO') {
            $enviar.prop('disabled', true);
            cargarCatalogo();
          }
        }
      });
  });

  // ── Recorrido en vivo: «Ir a la siguiente parada» ─────────────────────

  const $ruta = $('#ruta-paradas');
  const $siguiente = $('[data-accion="siguiente-parada"]');
  const $estadoRuta = $('.route-status');

  function mensajeRuta(texto, esError) {
    $estadoRuta.text(texto || '').toggleClass('is-error', Boolean(esError));
  }

  function pintarRecorrido(recorrido) {
    estado.recorrido = recorrido;
    $ruta.empty();

    if (!recorrido) {
      $('[data-hero="etiqueta"]').text('SIN TOUR EN CURSO');
      $('[data-hero="grupo"]').text('CHICHÉN ITZÁ · CATÁLOGO ABIERTO');
      $('[data-hero="titulo"]').text('Aún no tienes un tour en vivo');
      $('[data-hero="descripcion"]').text('Explora el catálogo e inscríbete a un recorrido virtual.');
      $('[data-hero="duracion"]').text('—');
      $('[data-hero="inscritos"]').text('—');
      $('[data-hero="zona"]').text('Chichén Itzá');
      $('[data-hero="barra"]').css('width', '0%');
      $('[data-hero="progreso"]').text('0% completado');
      $('[data-hero="guia-iniciales"]').text('—');
      $('[data-hero="guia-nombre"]').text('Sin guía');
      $('[data-hero="accion"]').attr('for', 'portal-tours').text('Explorar tours →');

      $('[data-recorrido="encabezado"]').text('SIN TOUR EN VIVO');
      $('[data-recorrido="descripcion"]').text('No estás inscrito en ningún tour en vivo en este momento.');
      $('[data-recorrido="grupo"]').text('Sin grupo activo');
      $('[data-recorrido="guia-iniciales"]').text('—');
      $('[data-recorrido="guia-nombre"]').text('Sin guía');
      $('[data-recorrido="inscritos-grupo"]').text('0 exploradores inscritos');
      $('[data-recorrido="minutos"]').text('0');
      $ruta.css('grid-template-columns', '1fr').append(
        $('<li class="vacia">').text('Cuando uno de tus tours esté en vivo, aquí verás su ruta.'),
      );
      $siguiente.prop('hidden', true);
      return;
    }

    const { tour, inscripcion, siguiente } = recorrido;
    const paradas = tour.paradas;
    const actual = inscripcion.paradaActual;
    const indiceActual = paradas.findIndex((p) => p.orden === actual);
    const paradaActualObj = indiceActual >= 0 ? paradas[indiceActual] : paradas[0];

    // Tarjeta hero de Inicio
    $('[data-hero="etiqueta"]').text('TOUR EN CURSO');
    $('[data-hero="grupo"]').text('CHICHÉN ITZÁ · ' + tour.nombreGrupo.toUpperCase());
    $('[data-hero="titulo"]').text(tour.titulo);
    $('[data-hero="descripcion"]').text(
      paradaActualObj
        ? 'Tu grupo está explorando ' + paradaActualObj.zona.nombre + '. Retoma el recorrido desde tu parada actual.'
        : tour.descripcion,
    );
    $('[data-hero="duracion"]').text(tour.duracionMin + ' min');
    $('[data-hero="inscritos"]').text(tour.inscritos + ' participantes');
    $('[data-hero="zona"]').text(paradaActualObj ? paradaActualObj.zona.nombre : 'Chichén Itzá');
    $('[data-hero="barra"]').css('width', inscripcion.progresoPorcentaje + '%');
    $('[data-hero="progreso"]').text(inscripcion.progresoPorcentaje + '% completado');
    $('[data-hero="guia-iniciales"]').text(tour.guia ? tour.guia.iniciales : '—');
    $('[data-hero="guia-nombre"]').text(tour.guia ? tour.guia.nombre : 'Autoguiado');
    $('[data-hero="accion"]').attr('for', 'v-experiencia').text('Continuar tour →');

    // Vista Experiencia en vivo
    $('[data-recorrido="encabezado"]').text('EN VIVO · ' + tour.categoria.toUpperCase());
    $('[data-recorrido="descripcion"]').text(
      'Estás explorando «' + tour.titulo + '» con el ' + tour.nombreGrupo + '.',
    );
    $('[data-recorrido="grupo"]').text(tour.nombreGrupo);
    $('[data-recorrido="guia-iniciales"]').text(tour.guia ? tour.guia.iniciales : '—');
    $('[data-recorrido="guia-nombre"]').text(tour.guia ? tour.guia.nombre : 'Autoguiado');
    $('[data-recorrido="guia-especialidad"]').text(tour.guia ? tour.guia.especialidad : 'Sin guía asignado');
    $('[data-recorrido="inscritos-grupo"]').text(tour.inscritos + ' exploradores inscritos');
    $('[data-recorrido="progreso"]').text(inscripcion.progresoPorcentaje + '%');
    $('[data-recorrido="barra"] > i').css('width', inscripcion.progresoPorcentaje + '%');
    $('[data-recorrido="minutos"]').text(String(inscripcion.minutosExplorados));
    $('[data-recorrido="paradas"]').text(indiceActual + 1 + '/' + paradas.length);

    $ruta.css('grid-template-columns', 'repeat(' + paradas.length + ', 1fr)');
    paradas.forEach(function (p, i) {
      const completada = i < indiceActual;
      const enCurso = i === indiceActual;
      const etiqueta = completada
        ? 'Completado'
        : enCurso
          ? 'Explorando ahora'
          : siguiente && p.orden === siguiente.orden
            ? 'Siguiente parada'
            : i === paradas.length - 1
              ? 'Parada final'
              : 'Pendiente';
      $ruta.append(
        $('<li>')
          .attr({ 'data-zona-id': String(p.zona.idZona), title: 'Haz clic para ver la galería de ' + p.zona.nombre })
          .toggleClass('complete', completada)
          .toggleClass('current', enCurso)
          .attr('aria-current', enCurso ? 'step' : null)
          .append($('<i aria-hidden="true">').text(completada ? '✓' : String(i + 1)))
          .append($('<span>').append($('<b>').text(p.zona.nombre), $('<small>').text(etiqueta))),
      );
    });

    // En la carga inicial sincroniza el visor con la zona de la parada actual
    if (!estado.visor.inicializado) {
      estado.visor.inicializado = true;
      if (paradaActualObj) seleccionarZonaVisor(paradaActualObj.zona.idZona, 0);
      else pintarVisor();
    }

    $siguiente.prop('hidden', false).removeAttr('aria-busy');
    if (siguiente) {
      const texto = actual === null ? 'Ir a la primera parada' : 'Ir a la siguiente parada';
      $siguiente.prop('disabled', false).attr('aria-label', texto + ': ' + siguiente.zona.nombre);
      campo($siguiente, 'texto', texto);
      campo($siguiente, 'icono', '→');
    } else {
      $siguiente.prop('disabled', true).removeAttr('aria-label');
      campo($siguiente, 'texto', 'Recorrido completado');
      campo($siguiente, 'icono', '✓');
    }
  }

  function cargarMensajes() {
    const recorrido = estado.recorrido;
    const $lista = $('#chat-mensajes');
    if (!recorrido) {
      $lista.empty();
      return Promise.resolve();
    }
    return RutaApi.get('/api/tours/' + encodeURIComponent(recorrido.tour.idTour) + '/mensajes')
      .then(function (r) {
        $lista.empty();
        if (r.mensajes.length === 0) {
          $lista.append($('<li class="chat-empty">').text('Aún no hay mensajes en este recorrido.'));
          return;
        }
        r.mensajes.slice(-8).forEach(function (m) {
          $lista.append(
            $('<li>').append($('<b>').text(m.iniciales + ': '), document.createTextNode(m.contenido)),
          );
        });
      })
      .catch(function () {});
  }

  $('#form-mensaje').on('submit', function (evento) {
    evento.preventDefault();
    const recorrido = estado.recorrido;
    if (!recorrido) return;
    const $input = $(this).find('[name="contenido"]');
    const contenido = String($input.val()).trim();
    if (!contenido) return;
    const $btn = $(this).find('button[type="submit"]').prop('disabled', true);

    RutaApi.post('/api/tours/' + encodeURIComponent(recorrido.tour.idTour) + '/mensajes', { contenido: contenido })
      .then(function () {
        $input.val('');
        cargarMensajes();
      })
      .catch(function (error) {
        mensajeRuta(error.message, true);
      })
      .finally(function () {
        $btn.prop('disabled', false);
      });
  });

  // ── Visor interactivo del recorrido (Fotos clicables, Miniaturas, Video 360° y Audio) ──

  const $visor = $('#visor-tour');
  const $imgEscena = $('#escena-imagen');
  const $videoWrap = $('#escena-video');
  const $iframe = $('#escena-iframe');
  const $miniaturas = $('#escena-miniaturas');
  const $subtitulos = $('#subtitulos-narracion');
  const $btnAudio = $('#btn-escuchar-relato');
  const $btnHallazgo = $('[data-accion="hallazgo"]');

  function detenerNarracion() {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    estado.visor.narrando = false;
    $btnAudio.html('Escuchar relato <span>▶</span>');
    $subtitulos.prop('hidden', true).text('');
  }

  function obtenerEscena(idZona) {
    return ESCENAS_ZONA[idZona] || ESCENAS_ZONA[1];
  }

  function pintarVisor() {
    const escena = obtenerEscena(estado.visor.idZona);
    const vistas = escena.vistas;
    const idx = ((estado.visor.indice % vistas.length) + vistas.length) % vistas.length;
    estado.visor.indice = idx;
    const vista = vistas[idx];
    const esVideo = estado.visor.modo === 'video';

    $visor.toggleClass('is-video', esVideo);
    $('[data-modo-visor]').each(function () {
      $(this).toggleClass('is-active', $(this).attr('data-modo-visor') === estado.visor.modo);
    });

    if (esVideo) {
      detenerNarracion();
      $imgEscena.prop('hidden', true);
      $videoWrap.prop('hidden', false);
      if ($iframe.attr('src') !== escena.videoUrl) {
        $iframe.attr('src', escena.videoUrl);
      }
      $('#escena-etiqueta').text(escena.nombre.toUpperCase() + ' · VIDEO 360°');
      $('#escena-titulo-pie').text(escena.videoTitulo);
      $('#escena-desc-pie').text('Arrastra dentro del video para mirar en 360° o vuelve a «Fotos» para los puntos de detalle.');
    } else {
      $videoWrap.prop('hidden', true);
      if ($iframe.attr('src')) $iframe.attr('src', '');
      $imgEscena
        .prop('hidden', false)
        .removeClass('is-entering')
        .attr({ src: vista.imagen, alt: vista.titulo });
      // Dispara transición suave al cambiar de foto
      void $imgEscena[0].offsetWidth;
      $imgEscena.addClass('is-entering');

      $('#escena-etiqueta').text(
        escena.nombre.toUpperCase() + ' · VISTA ' + (idx + 1) + ' DE ' + vistas.length,
      );
      $('#escena-titulo-pie').text(vista.etiqueta);
      $('#escena-desc-pie').text(vista.pie);
    }

    // Tira de miniaturas (fotos + acceso directo a Video 360°)
    $miniaturas.empty();
    vistas.forEach(function (v, i) {
      const activo = !esVideo && i === idx;
      $miniaturas.append(
        $('<button type="button" class="filmstrip-item" role="listitem">')
          .toggleClass('is-active', activo)
          .attr('data-vista-idx', String(i))
          .append(
            $('<img>').attr({ src: v.imagen, alt: v.etiqueta, loading: 'lazy' }),
            $('<span>').text(v.etiqueta),
          ),
      );
    });
    $miniaturas.append(
      $('<button type="button" class="filmstrip-item is-video-thumb" role="listitem">')
        .toggleClass('is-active', esVideo)
        .attr('data-modo-visor', 'video')
        .append($('<div class="video-thumb-badge">').text('▶ 360°'), $('<span>').text('Video inmersivo')),
    );

    // Tarjeta de descubrimiento sincronizada
    $('#descubrimiento-num').text(String(idx + 1).padStart(2, '0'));
    $('#descubrimiento-categoria').text(vista.categoria);
    $('#descubrimiento-titulo').text(vista.titulo);
    $('#descubrimiento-texto').text(vista.texto);

    const claveHallazgo = estado.visor.idZona + '-' + idx;
    const yaRegistrado = estado.visor.hallazgosRegistrados.has(claveHallazgo);
    $btnHallazgo
      .attr('data-puntos', String(vista.puntos))
      .prop('disabled', yaRegistrado)
      .text(yaRegistrado ? 'Hallazgo registrado ✓' : 'Registrar hallazgo (+' + vista.puntos + ' pts)');

    // Sincronizar pins del mapa
    $('[data-mapa-zona]').each(function () {
      const activa = Number($(this).attr('data-mapa-zona')) === estado.visor.idZona;
      $(this).toggleClass('is-active', activa);
    });
    $('#mapa-paso').text('Vista ' + (idx + 1) + ' de ' + vistas.length);
  }

  function seleccionarZonaVisor(idZona, indice) {
    detenerNarracion();
    estado.visor.idZona = ESCENAS_ZONA[idZona] ? idZona : 1;
    estado.visor.indice = indice || 0;
    estado.visor.modo = 'foto';
    pintarVisor();
  }

  // Clic directo sobre la imagen → avanza a la siguiente fotografía del monumento
  $imgEscena.on('click', function () {
    detenerNarracion();
    estado.visor.indice += 1;
    pintarVisor();
  });

  $('#btn-escena-anterior').on('click', function () {
    detenerNarracion();
    estado.visor.modo = 'foto';
    estado.visor.indice -= 1;
    pintarVisor();
  });

  $('#btn-escena-siguiente').on('click', function () {
    detenerNarracion();
    estado.visor.modo = 'foto';
    estado.visor.indice += 1;
    pintarVisor();
  });

  $visor.on('click', '[data-modo-visor]', function () {
    estado.visor.modo = $(this).attr('data-modo-visor');
    pintarVisor();
  });

  $miniaturas.on('click', '[data-modo-visor="video"]', function () {
    estado.visor.modo = 'video';
    pintarVisor();
  });

  $miniaturas.on('click', '[data-vista-idx]', function () {
    detenerNarracion();
    estado.visor.modo = 'foto';
    estado.visor.indice = Number($(this).attr('data-vista-idx'));
    pintarVisor();
  });

  $('[data-mapa-zona]').on('click', function () {
    const idZona = Number($(this).attr('data-mapa-zona'));
    seleccionarZonaVisor(idZona, 0);
    mensajeRuta('Explorando vistas de ' + obtenerEscena(idZona).nombre + '.');
  });

  // Clic en las paradas de la ruta inferior para previsualizar cualquier parada de la ruta
  $('#ruta-paradas').on('click', 'li[data-zona-id]', function () {
    const idZona = Number($(this).attr('data-zona-id'));
    seleccionarZonaVisor(idZona, 0);
    mensajeRuta('Viendo galería de ' + obtenerEscena(idZona).nombre + '.');
  });

  // Clic en la foto del hero de inicio → entra directo al recorrido interactivo
  $('#hero-recorrido').on('click', 'img', function () {
    if (estado.recorrido) $('#v-experiencia').prop('checked', true).trigger('change');
  });

  // Pantalla completa en el visor
  $('#btn-pantalla-completa').on('click', function () {
    const el = $visor[0];
    if (!document.fullscreenElement && el.requestFullscreen) {
      el.requestFullscreen().catch(function () {});
    } else if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(function () {});
    }
  });

  // Narración en voz alta (Web Speech API) + subtítulos automáticos
  $btnAudio.on('click', function () {
    if (estado.visor.narrando) {
      detenerNarracion();
      return;
    }
    const escena = obtenerEscena(estado.visor.idZona);
    const vista = escena.vistas[estado.visor.indice];
    const texto = vista.titulo + '. ' + vista.texto;

    if (estado.participante?.subtitulosActivos || !('speechSynthesis' in window)) {
      $subtitulos.text(texto).prop('hidden', false);
    }

    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const voz = new SpeechSynthesisUtterance(texto);
      voz.lang = estado.participante?.idioma === 'en' ? 'en-US' : 'es-MX';
      voz.rate = 1;
      voz.onend = detenerNarracion;
      voz.onerror = detenerNarracion;
      estado.visor.narrando = true;
      $btnAudio.html('Detener relato <span>■</span>');
      $subtitulos.text(texto).prop('hidden', false);
      window.speechSynthesis.speak(voz);
    }
  });

  // Teclas ← y → para recorrer las vistas cuando estás en el tour en vivo
  $(document).on('keydown', function (e) {
    if (!$('#v-experiencia').is(':checked')) return;
    if ($(e.target).is('input, textarea, select')) return;
    if (e.key === 'ArrowRight') $('#btn-escena-siguiente').trigger('click');
    else if (e.key === 'ArrowLeft') $('#btn-escena-anterior').trigger('click');
  });

  // Al volver al portal, detiene audio y video en reproducción
  $('input[name="vista"]').on('change', function () {
    if (!$('#v-experiencia').is(':checked')) {
      detenerNarracion();
      if ($iframe.attr('src')) {
        $iframe.attr('src', '');
        estado.visor.modo = 'foto';
        pintarVisor();
      }
    }
  });

  $('[data-accion="hallazgo"]').on('click', function () {
    const recorrido = estado.recorrido;
    if (!recorrido) return mensajeRuta('Necesitas un tour en vivo para registrar hallazgos.', true);
    const $btn = $(this).prop('disabled', true);
    const puntos = Number($btn.attr('data-puntos') || 50);
    const clave = estado.visor.idZona + '-' + estado.visor.indice;

    RutaApi.post('/api/tours/' + encodeURIComponent(recorrido.tour.idTour) + '/hallazgos', { puntosOtorgados: puntos })
      .then(function (r) {
        estado.visor.hallazgosRegistrados.add(clave);
        estado.participante.puntos = r.puntos;
        estado.participante.nivel = r.nivel;
        pintarCuenta(estado.participante);
        cargarEstadisticas();
        $btn.text('Hallazgo registrado ✓');
        mensajeRuta('¡Hallazgo registrado! +' + puntos + ' puntos acumulados.');
      })
      .catch(function (error) {
        mensajeRuta(error.message, true);
        $btn.prop('disabled', false);
      });
  });

  function cargarRecorrido() {
    return RutaApi.get('/api/me/recorrido')
      .then(function (r) {
        pintarRecorrido(r.recorrido);
        return cargarMensajes();
      })
      .catch(function (error) {
        if (error.status === 401) return window.location.replace('/');
        mensajeRuta(error.message, true);
      });
  }

  $siguiente.on('click', function () {
    const recorrido = estado.recorrido;
    if (!recorrido || !recorrido.siguiente) return;
    $siguiente.prop('disabled', true).attr('aria-busy', 'true');
    mensajeRuta('');

    RutaApi.post('/api/tours/' + encodeURIComponent(recorrido.tour.idTour) + '/recorrido/siguiente', {
      paradaActual: recorrido.inscripcion.paradaActual,
    })
      .then(function (r) {
        pintarRecorrido(r.recorrido);
        const llegada = r.recorrido.tour.paradas.find(function (p) {
          return p.orden === r.recorrido.inscripcion.paradaActual;
        });
        if (llegada) seleccionarZonaVisor(llegada.zona.idZona, 0);
        mensajeRuta(
          r.recorrido.siguiente
            ? 'Llegaste a ' + llegada.zona.nombre + '.'
            : 'Llegaste a la parada final: ' + llegada.zona.nombre + '. ¡Recorrido completado!',
        );
      })
      .catch(function (error) {
        if (error.status === 401) return window.location.replace('/');
        mensajeRuta(error.message, true);
        // Si la vista estaba desactualizada (otra pestaña avanzó), se recarga la posición real.
        cargarRecorrido();
      });
  });

  // ── Sesión ─────────────────────────────────────────────────────────────

  $('[data-accion="salir"]').on('click', function (evento) {
    evento.preventDefault();
    RutaApi.cerrarSesion();
  });

  RutaApi.exigirSesion().then(function (participante) {
    estado.participante = participante;
    estado.zona = participante.zonaHoraria || estado.zona;
    pintarCuenta(participante);
    if (window.location.hash === '#inscripcion-tour') window.location.hash = '';
    cargarCatalogo();
    cargarReservas();
    cargarRecorrido();
    cargarEstadisticas();
    pintarVisor();

    // Actualización periódica en tiempo real mientras la pestaña esté visible.
    setInterval(function () {
      if (document.hidden || window.location.hash === '#inscripcion-tour') return;
      if ($('#v-experiencia').is(':checked')) {
        cargarRecorrido();
      } else if ($('#portal-tours').is(':checked')) {
        cargarCatalogo();
      }
    }, 15000);
  });
});
