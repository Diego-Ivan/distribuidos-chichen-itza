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

  // ── Reservas (pantalla de inicio) ──────────────────────────────────────

  function cargarReservas() {
    return RutaApi.get('/api/me/inscripciones')
      .then(function (r) {
        const proximas = r.inscripciones.filter(function (i) {
          return i.tour.estado !== 'COMPLETADO';
        });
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
      $('[data-recorrido="encabezado"]').text('SIN TOUR EN VIVO');
      $('[data-recorrido="descripcion"]').text('No estás inscrito en ningún tour en vivo en este momento.');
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

    $('[data-recorrido="encabezado"]').text('EN VIVO · ' + tour.categoria.toUpperCase());
    $('[data-recorrido="descripcion"]').text(
      'Estás explorando «' + tour.titulo + '» con el ' + tour.nombreGrupo + '.',
    );
    $('[data-recorrido="progreso"]').text(inscripcion.progresoPorcentaje + '%');
    $('[data-recorrido="barra"] > i').css('width', inscripcion.progresoPorcentaje + '%');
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

  function cargarRecorrido() {
    return RutaApi.get('/api/me/recorrido')
      .then(function (r) {
        pintarRecorrido(r.recorrido);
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
  });
});
