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
          .toggleClass('complete', completada)
          .toggleClass('current', enCurso)
          .attr('aria-current', enCurso ? 'step' : null)
          .append($('<i aria-hidden="true">').text(completada ? '✓' : String(i + 1)))
          .append($('<span>').append($('<b>').text(p.zona.nombre), $('<small>').text(etiqueta))),
      );
    });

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

  $('[data-accion="hallazgo"]').on('click', function () {
    const recorrido = estado.recorrido;
    if (!recorrido) return mensajeRuta('Necesitas un tour en vivo para registrar hallazgos.', true);
    const $btn = $(this).prop('disabled', true);
    const puntos = Number($btn.attr('data-puntos') || 50);

    RutaApi.post('/api/tours/' + encodeURIComponent(recorrido.tour.idTour) + '/hallazgos', { puntosOtorgados: puntos })
      .then(function (r) {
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
