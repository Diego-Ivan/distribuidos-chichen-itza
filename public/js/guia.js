/**
 * Panel administrativo del guía (jQuery $.ajax + actualización en tiempo real).
 * Conecta Resumen, Participantes y roles, Tours, Zonas geográficas y Red de servidores.
 * Todo texto recibido de la API se inserta con .text() (nunca HTML sin escapar).
 */
$(function () {
  'use strict';

  const ETIQUETA_ROL = {
    EXPLORADOR: 'Explorador',
    FOTOGRAFO: 'Fotógrafo',
    GUIA_ASISTENTE: 'Guía asistente',
    GUIA_PRINCIPAL: 'Guía principal',
  };

  const ETIQUETA_CONEXION = {
    EN_LINEA: { texto: 'En línea', clase: 'on' },
    EN_RECORRIDO: { texto: 'En recorrido', clase: 'tour' },
    DESCONECTADO: { texto: 'Desconectado', clase: 'off' },
  };

  const ETIQUETA_ACCESO = {
    TODOS: 'Todos los participantes',
    CON_GUIA: 'Grupos con guía',
    SOLO_GUIAS: 'Guías únicamente',
  };

  const ETIQUETA_ESTADO_ZONA = {
    DISPONIBLE: 'Disponible',
    MANTENIMIENTO: 'Mantenimiento',
    ACCESO_RESTRINGIDO: 'Acceso restringido',
  };

  const ETIQUETA_ESTADO_NODO = {
    OPERATIVO: { texto: 'Operativo', clase: '' },
    CARGA_ALTA: { texto: 'Carga alta', clase: 'warning' },
    FUERA_DE_SERVICIO: { texto: 'Fuera de servicio', clase: 'warning' },
  };

  const estado = {
    guia: null,
    participantes: new Map(),
    zonas: new Map(),
    tours: new Map(),
    nodos: [],
    filtroParticipantes: { q: '', rol: '' },
    participanteEditando: null,
    zonaEditando: null,
  };

  function iconoSvg(id) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#' + id);
    svg.appendChild(use);
    return $(svg);
  }

  function formatearHora(iso) {
    return new Intl.DateTimeFormat('es-MX', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(iso));
  }

  function horaActualTexto() {
    return new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date());
  }

  function cerrarModal() {
    window.location.hash = '';
  }

  function poblarSelectores() {
    const zonas = [...estado.zonas.values()];
    $('[data-select="zonas"]').each(function () {
      const $sel = $(this);
      const valorActual = $sel.val();
      const primera = $sel.find('option').first().clone();
      $sel.empty().append(primera);
      zonas.forEach(function (z) {
        $sel.append($('<option>').val(String(z.idZona)).text(z.nombre));
      });
      if (valorActual) $sel.val(valorActual);
    });

    $('[data-select="zonas-req"]').each(function () {
      const $sel = $(this);
      const valorActual = $sel.val();
      $sel.empty();
      zonas.forEach(function (z) {
        $sel.append($('<option>').val(String(z.idZona)).text(z.nombre));
      });
      if (valorActual) $sel.val(valorActual);
    });

    const guias = [...estado.participantes.values()].filter(function (p) {
      return p.tipo === 'GUIA';
    });
    $('[data-select="guias"]').each(function () {
      const $sel = $(this);
      const valorActual = $sel.val();
      $sel.empty().append($('<option>').val('').text('Sin guía (autoguiado)'));
      guias.forEach(function (g) {
        $sel.append($('<option>').val(g.idParticipante).text(g.nombre + ' ' + g.apellido));
      });
      if (valorActual !== undefined && valorActual !== null) $sel.val(valorActual);
      else if (estado.guia) $sel.val(estado.guia.idParticipante);
    });

    $('[data-select="nodos"]').each(function () {
      const $sel = $(this);
      const valorActual = $sel.val();
      $sel.empty().append($('<option>').val('').text('Automático'));
      estado.nodos.forEach(function (n) {
        $sel.append($('<option>').val(n.idNodo).text(n.region + ' (' + n.idNodo + ')'));
      });
      if (valorActual) $sel.val(valorActual);
    });
  }

  // ── Resumen de operaciones ───────────────────────────────────────────────

  function cargarResumen() {
    return RutaApi.get('/api/admin/resumen')
      .then(function (r) {
        const res = r.resumen;
        $('[data-resumen="participantes"]').text(String(res.participantesActivos));
        $('[data-resumen="participantes-sub"]').text(res.avataresEnLinea + ' conectados ahora');
        $('[data-resumen="tours"]').text(String(res.toursAbiertos).padStart(2, '0'));
        $('[data-resumen="tours-sub"]').text(res.toursEnVivo + ' en vivo ahora');
        $('[data-resumen="zonas"]').text(String(res.zonasDisponibles).padStart(2, '0'));
        $('[data-resumen="zonas-sub"]').text('de ' + res.zonasTotales + ' totales');
        $('[data-resumen="red"]').text(res.red.disponibilidad + '%');
        $('[data-resumen="red-sub"]').text('Latencia prom. ' + res.red.latenciaPromedioMs + ' ms');
        $('[data-resumen="nodos-activos"]').text(res.red.nodosActivos + '/' + res.red.totalNodos);
        $('[data-resumen="latencia-prom"]').text(res.red.latenciaPromedioMs + ' ms');

        const tv = res.tourEnVivo;
        const $ruta = $('#resumen-ruta').empty();
        if (tv) {
          $('[data-resumen="vivo-codigo"]').text('EN CURSO · ' + tv.codigo);
          $('[data-resumen="vivo-titulo"]').text(tv.titulo);
          $('[data-resumen="vivo-descripcion"]').text(tv.descripcion || 'Recorrido virtual en vivo.');
          $('[data-resumen="vivo-duracion"]').text(tv.duracionMin + ' min');
          $('[data-resumen="vivo-zona"]').text(tv.paradas[0] ? tv.paradas[0].zona.nombre : 'Chichén Itzá');
          $('[data-resumen="vivo-guia-iniciales"]').text(tv.guia ? tv.guia.iniciales : '—');
          $('[data-resumen="vivo-inscritos"]').text('+' + tv.inscritos);
          $('[data-resumen="vivo-inscritos-num"]').text(String(tv.inscritos));
          $('[data-resumen="vivo-progreso"]').text(tv.progresoPorcentaje + '%');
          $('[data-resumen="vivo-barra"]').css('width', tv.progresoPorcentaje + '%');

          tv.paradas.forEach(function (p, i) {
            const $li = $('<li>').toggleClass('active', i === 0);
            $li.append($('<i>').text(i === 0 ? '' : ''));
            $li.append(
              $('<div>').append(
                $('<b>').text(p.zona.nombre),
                $('<span>').text('Parada ' + p.orden + ' · Cap. ' + p.zona.capacidadMax),
              ),
            );
            $ruta.append($li);
          });
        } else {
          $('[data-resumen="vivo-codigo"]').text('SIN TOUR EN VIVO');
          $('[data-resumen="vivo-titulo"]').text('Ningún tour activo en este momento');
          $('[data-resumen="vivo-descripcion"]').text('Inicia un tour desde la pestaña «Tours y avatares».');
          $('[data-resumen="vivo-progreso"]').text('0%');
          $('[data-resumen="vivo-barra"]').css('width', '0%');
          $('[data-resumen="vivo-inscritos-num"]').text('0');
        }

        const gd = res.guiaDestacado;
        if (gd) {
          $('[data-resumen="destacado-iniciales"]').text(gd.iniciales);
          $('[data-resumen="destacado-nombre"]').text(gd.nombre);
          $('[data-resumen="destacado-especialidad"]').text(gd.especialidad);
          $('[data-resumen="destacado-calificacion"]').text(gd.calificacionPromedio ? gd.calificacionPromedio.toFixed(1) : '—');
          $('[data-resumen="destacado-tours"]').text(String(gd.toursRealizados));
        }
      })
      .catch(function (err) {
        if (err.status === 401) window.location.replace('/');
      });
  }

  // ── Participantes y roles ────────────────────────────────────────────────

  function pintarParticipantes(lista) {
    const $tbody = $('#tabla-participantes').empty();
    if (lista.length === 0) {
      $tbody.append($('<tr>').append($('<td colspan="5">').text('No se encontraron participantes con esos criterios.')));
    } else {
      lista.forEach(function (p) {
        const rol = p.avatar ? p.avatar.rol : 'EXPLORADOR';
        const conn = ETIQUETA_CONEXION[p.avatar ? p.avatar.estadoConexion : 'DESCONECTADO'] || ETIQUETA_CONEXION.DESCONECTADO;
        const $tr = $('<tr>');

        $tr.append(
          $('<td>').append(
            $('<div class="person">').append(
              $('<span>').text(p.avatar ? p.avatar.iniciales : p.nombre[0] + p.apellido[0]),
              $('<p>').append($('<b>').text(p.nombre + ' ' + p.apellido), $('<small>').text(p.correo)),
            ),
          ),
        );
        $tr.append($('<td>').append($('<mark>').text(ETIQUETA_ROL[rol] || rol)));
        $tr.append($('<td>').text(p.zonaNombre || 'Sin zona'));
        $tr.append($('<td>').append($('<i>').addClass('status ' + conn.clase), document.createTextNode(conn.texto)));

        const $acciones = $('<div class="actions">');
        $acciones.append(
          $('<a href="#editar-participante">')
            .attr({ 'aria-label': 'Editar a ' + p.nombre, 'data-editar-participante': p.idParticipante })
            .append(iconoSvg('i-edit')),
        );
        const $btnDel = $('<button type="button">')
          .attr({ 'aria-label': 'Eliminar a ' + p.nombre, 'data-eliminar-participante': p.idParticipante })
          .append(iconoSvg('i-trash'));
        if (estado.guia && p.idParticipante === estado.guia.idParticipante) {
          $btnDel.prop('disabled', true).attr('title', 'No puedes darte de baja a ti mismo');
        }
        $acciones.append($btnDel);
        $tr.append($('<td>').append($acciones));
        $tbody.append($tr);
      });
    }
    $('#participantes-conteo').text('Mostrando ' + lista.length + ' participantes activos');
    $('#participantes-status').text('Actualizado ' + horaActualTexto());
  }

  function cargarParticipantes() {
    const query = {};
    if (estado.filtroParticipantes.q) query.q = estado.filtroParticipantes.q;
    if (estado.filtroParticipantes.rol) query.rol = estado.filtroParticipantes.rol;

    return RutaApi.get('/api/admin/participantes', query)
      .then(function (r) {
        if (!query.q && !query.rol) {
          estado.participantes = new Map(
            r.participantes.map(function (p) {
              return [p.idParticipante, p];
            }),
          );
          poblarSelectores();
        } else {
          r.participantes.forEach(function (p) {
            estado.participantes.set(p.idParticipante, p);
          });
        }
        pintarParticipantes(r.participantes);
      })
      .catch(function (err) {
        if (err.status === 401) return window.location.replace('/');
        $('#participantes-status').text(err.message);
      });
  }

  let timerBusqueda = null;
  $('#buscar-participantes').on('input', function () {
    const val = String($(this).val()).trim();
    clearTimeout(timerBusqueda);
    timerBusqueda = setTimeout(function () {
      estado.filtroParticipantes.q = val;
      cargarParticipantes();
    }, 250);
  });

  $('#filtro-rol').on('change', function () {
    estado.filtroParticipantes.rol = String($(this).val());
    cargarParticipantes();
  });

  $('#btn-refrescar-participantes').on('click', cargarParticipantes);

  const $formNuevoPart = $('#form-nuevo-participante');
  $formNuevoPart.on('submit', function (e) {
    e.preventDefault();
    RutaApi.limpiarErrores($formNuevoPart);
    const $btn = $formNuevoPart.find('button[type="submit"]').prop('disabled', true);
    const idZonaVal = $formNuevoPart.find('[name="idZona"]').val();

    RutaApi.post('/api/admin/participantes', {
      nombre: $formNuevoPart.find('[name="nombre"]').val(),
      apellido: $formNuevoPart.find('[name="apellido"]').val(),
      correo: $formNuevoPart.find('[name="correo"]').val(),
      password: $formNuevoPart.find('[name="password"]').val(),
      rol: $formNuevoPart.find('[name="rol"]').val(),
      idZona: idZonaVal ? Number(idZonaVal) : null,
    })
      .then(function () {
        $formNuevoPart[0].reset();
        cerrarModal();
        cargarParticipantes();
        cargarZonas();
        cargarResumen();
      })
      .catch(function (err) {
        RutaApi.mostrarError($formNuevoPart, err);
      })
      .finally(function () {
        $btn.prop('disabled', false);
      });
  });

  const $formEditarPart = $('#form-editar-participante');
  $('#tabla-participantes').on('click', '[data-editar-participante]', function () {
    const p = estado.participantes.get($(this).attr('data-editar-participante'));
    if (!p) return;
    estado.participanteEditando = p.idParticipante;
    RutaApi.limpiarErrores($formEditarPart);
    $formEditarPart.find('[name="nombre"]').val(p.nombre);
    $formEditarPart.find('[name="apellido"]').val(p.apellido);
    $formEditarPart.find('[name="correo"]').val(p.correo);
    $formEditarPart.find('[name="rol"]').val(p.avatar ? p.avatar.rol : 'EXPLORADOR');
    $formEditarPart.find('[name="idZona"]').val(p.idZona ? String(p.idZona) : '');
  });

  $formEditarPart.on('submit', function (e) {
    e.preventDefault();
    if (!estado.participanteEditando) return;
    RutaApi.limpiarErrores($formEditarPart);
    const $btn = $formEditarPart.find('button[type="submit"]').prop('disabled', true);
    const idZonaVal = $formEditarPart.find('[name="idZona"]').val();

    RutaApi.patch('/api/admin/participantes/' + encodeURIComponent(estado.participanteEditando), {
      nombre: $formEditarPart.find('[name="nombre"]').val(),
      apellido: $formEditarPart.find('[name="apellido"]').val(),
      rol: $formEditarPart.find('[name="rol"]').val(),
      idZona: idZonaVal ? Number(idZonaVal) : null,
    })
      .then(function () {
        estado.participanteEditando = null;
        cerrarModal();
        cargarParticipantes();
        cargarZonas();
        cargarResumen();
      })
      .catch(function (err) {
        RutaApi.mostrarError($formEditarPart, err);
      })
      .finally(function () {
        $btn.prop('disabled', false);
      });
  });

  $('#tabla-participantes').on('click', '[data-eliminar-participante]', function () {
    const id = $(this).attr('data-eliminar-participante');
    const p = estado.participantes.get(id);
    if (!p) return;
    if (!window.confirm('¿Dar de baja a ' + p.nombre + ' ' + p.apellido + '? Su sesión quedará invalidada.')) return;
    RutaApi.del('/api/admin/participantes/' + encodeURIComponent(id))
      .then(function () {
        cargarParticipantes();
        cargarZonas();
        cargarResumen();
      })
      .catch(function (err) {
        $('#participantes-status').text(err.message);
      });
  });

  // ── Zonas geográficas ────────────────────────────────────────────────────

  function pintarZonas(zonas) {
    const $grid = $('#grid-zonas').empty();
    zonas.forEach(function (z, i) {
      const pct = z.capacidadMax > 0 ? Math.min(100, Math.round((z.ocupacionActual / z.capacidadMax) * 100)) : 0;
      const visual = 'z' + ((i % 4) + 1);
      const regla = (ETIQUETA_ACCESO[z.accesoMinimo] || z.accesoMinimo) +
        (z.nivelMinimo > 0 ? ' · Nivel ' + z.nivelMinimo + '+' : '') +
        (z.estado !== 'DISPONIBLE' ? ' (' + (ETIQUETA_ESTADO_ZONA[z.estado] || z.estado) + ')' : '');

      const $art = $('<article>');
      $art.append(
        $('<div class="zone-visual">')
          .addClass(visual)
          .append($('<span>').text('ZONA ' + String(z.idZona).padStart(2, '0')), $('<i>')),
      );
      $art.append(
        $('<div>').append(
          $('<h3>').text(z.nombre),
          $('<p>').append(iconoSvg('i-shield'), document.createTextNode(regla)),
          $('<label>').append($('<span>').text('Ocupación actual'), $('<b>').text(z.ocupacionActual + ' / ' + z.capacidadMax)),
          $('<div class="progress">').append($('<i>').css('width', pct + '%')),
          $('<a href="#nueva-zona">').attr('data-editar-zona', String(z.idZona)).text('Editar permisos'),
        ),
      );
      $grid.append($art);
    });
  }

  function cargarZonas() {
    return RutaApi.get('/api/admin/zonas')
      .then(function (r) {
        estado.zonas = new Map(
          r.zonas.map(function (z) {
            return [z.idZona, z];
          }),
        );
        pintarZonas(r.zonas);
        poblarSelectores();
      })
      .catch(function (err) {
        if (err.status === 401) window.location.replace('/');
      });
  }

  const $formZona = $('#form-zona');
  $('[data-accion="abrir-nueva-zona"]').on('click', function () {
    estado.zonaEditando = null;
    RutaApi.limpiarErrores($formZona);
    $formZona[0].reset();
    $('[data-zona-modal="eyebrow"]').text('NUEVA ZONA');
    $('[data-zona-modal="titulo"]').text('Agregar zona');
  });

  $('#grid-zonas').on('click', '[data-editar-zona]', function () {
    const id = Number($(this).attr('data-editar-zona'));
    const z = estado.zonas.get(id);
    if (!z) return;
    estado.zonaEditando = id;
    RutaApi.limpiarErrores($formZona);
    $('[data-zona-modal="eyebrow"]').text('CONTROL DE ACCESO');
    $('[data-zona-modal="titulo"]').text('Configurar zona');
    $formZona.find('[name="nombre"]').val(z.nombre);
    $formZona.find('[name="capacidadMax"]').val(String(z.capacidadMax));
    $formZona.find('[name="nivelMinimo"]').val(String(z.nivelMinimo));
    $formZona.find('[name="accesoMinimo"]').val(z.accesoMinimo);
    $formZona.find('[name="estado"]').val(z.estado);
  });

  $formZona.on('submit', function (e) {
    e.preventDefault();
    RutaApi.limpiarErrores($formZona);
    const $btn = $formZona.find('button[type="submit"]').prop('disabled', true);
    const payload = {
      nombre: $formZona.find('[name="nombre"]').val(),
      capacidadMax: Number($formZona.find('[name="capacidadMax"]').val()),
      nivelMinimo: Number($formZona.find('[name="nivelMinimo"]').val()),
      accesoMinimo: $formZona.find('[name="accesoMinimo"]').val(),
      estado: $formZona.find('[name="estado"]').val(),
    };

    const req = estado.zonaEditando
      ? RutaApi.patch('/api/admin/zonas/' + estado.zonaEditando, payload)
      : RutaApi.post('/api/admin/zonas', payload);

    req
      .then(function () {
        estado.zonaEditando = null;
        cerrarModal();
        cargarZonas();
        cargarResumen();
      })
      .catch(function (err) {
        RutaApi.mostrarError($formZona, err);
      })
      .finally(function () {
        $btn.prop('disabled', false);
      });
  });

  // ── Tours y supervisión ──────────────────────────────────────────────────

  function pintarTours(tours) {
    const $lista = $('#lista-tours-admin').empty();
    if (tours.length === 0) {
      $lista.append($('<p class="catalog-empty">').text('No hay tours registrados.'));
      return;
    }
    tours.forEach(function (t, i) {
      const esVivo = t.estado === 'EN_VIVO';
      const esProximo = t.estado === 'PROXIMO';
      const etiqueta = esVivo ? 'EN VIVO AHORA' : esProximo ? 'PRÓXIMO' : 'COMPLETADO';
      const numClase = esVivo ? 'tour-number live' : esProximo ? 'tour-number gold' : 'tour-number';

      const $art = $('<article>');
      $art.append($('<span>').addClass(numClase).text(String(i + 1).padStart(2, '0')));
      $art.append(
        $('<div>').append(
          $('<small>').text(etiqueta + ' · ' + t.codigo),
          $('<h3>').text(t.titulo),
          $('<p>').text(t.guia ? 'Guiado por ' + t.guia.nombre : 'Recorrido autoguiado'),
        ),
      );
      $art.append($('<dl>').append($('<dt>').text('HORARIO'), $('<dd>').text(formatearHora(t.fechaHora))));
      $art.append(
        $('<dl>').append($('<dt>').text('GRUPO'), $('<dd>').text(t.inscritos + ' / ' + t.capacidad + ' inscritos')),
      );
      $art.append(
        $('<div>').append(
          $('<div class="progress">').append($('<i>').css('width', t.progresoPorcentaje + '%')),
          $('<small>').text(esProximo ? 'Sin iniciar' : t.progresoPorcentaje + '% completado'),
        ),
      );

      if (esProximo) {
        $art.append(
          $('<button type="button" class="tour-action-btn">')
            .attr({ 'data-estado-tour': 'EN_VIVO', 'data-tour-id': t.idTour })
            .text('Iniciar en vivo'),
        );
      } else if (esVivo) {
        $art.append(
          $('<button type="button" class="tour-action-btn">')
            .attr({ 'data-estado-tour': 'COMPLETADO', 'data-tour-id': t.idTour })
            .text('Concluir tour'),
        );
      } else {
        $art.append($('<span class="tour-done-badge">').text('Finalizado'));
      }
      $lista.append($art);
    });
  }

  function cargarTours() {
    return RutaApi.get('/api/admin/tours')
      .then(function (r) {
        estado.tours = new Map(
          r.tours.map(function (t) {
            return [t.idTour, t];
          }),
        );
        pintarTours(r.tours);
      })
      .catch(function (err) {
        if (err.status === 401) window.location.replace('/');
      });
  }

  $('#lista-tours-admin').on('click', '[data-estado-tour]', function () {
    const $btn = $(this).prop('disabled', true);
    const idTour = $btn.attr('data-tour-id');
    const nuevoEstado = $btn.attr('data-estado-tour');
    RutaApi.patch('/api/admin/tours/' + encodeURIComponent(idTour), { estado: nuevoEstado })
      .then(function () {
        cargarTours();
        cargarResumen();
      })
      .catch(function (err) {
        window.alert(err.message);
        $btn.prop('disabled', false);
      });
  });

  const $formTour = $('#form-nuevo-tour');
  $formTour.on('submit', function (e) {
    e.preventDefault();
    RutaApi.limpiarErrores($formTour);
    const $btn = $formTour.find('button[type="submit"]').prop('disabled', true);
    const fechaLocal = String($formTour.find('[name="fechaHora"]').val());
    const z1 = Number($formTour.find('[name="zona1"]').val());
    const z2 = $formTour.find('[name="zona2"]').val();
    const zonas = z2 && Number(z2) !== z1 ? [z1, Number(z2)] : [z1];
    const idGuia = String($formTour.find('[name="idGuia"]').val() || '');
    const idNodo = String($formTour.find('[name="idNodo"]').val() || '');

    RutaApi.post('/api/admin/tours', {
      titulo: $formTour.find('[name="titulo"]').val(),
      categoria: $formTour.find('[name="categoria"]').val(),
      fechaHora: fechaLocal ? new Date(fechaLocal).toISOString() : '',
      duracionMin: Number($formTour.find('[name="duracionMin"]').val()),
      capacidad: Number($formTour.find('[name="capacidad"]').val()),
      idGuia: idGuia || null,
      idNodo: idNodo || undefined,
      zonas: zonas,
    })
      .then(function () {
        $formTour[0].reset();
        cerrarModal();
        cargarTours();
        cargarResumen();
      })
      .catch(function (err) {
        RutaApi.mostrarError($formTour, err);
      })
      .finally(function () {
        $btn.prop('disabled', false);
      });
  });

  // ── Red de servidores (NodoServidor) ─────────────────────────────────────

  function pintarNodos(red) {
    estado.nodos = red.nodos;
    poblarSelectores();

    $('[data-red="regiones"]').text(red.resumen.totalNodos + ' regiones conectadas');
    $('[data-red="disponibilidad"]').text(red.resumen.disponibilidad + '%');
    $('[data-red="latencia"]').text(red.resumen.latenciaPromedioMs + ' ms');
    $('[data-red="nodos"]').text(red.resumen.nodosActivos + ' / ' + red.resumen.totalNodos);

    const $grid = $('#grid-servidores').empty();
    red.nodos.forEach(function (n) {
      const est = ETIQUETA_ESTADO_NODO[n.estado] || ETIQUETA_ESTADO_NODO.OPERATIVO;
      const $art = $('<article>');
      $art.append(
        $('<div class="server-head">').append(
          iconoSvg('i-server'),
          $('<span>').addClass(est.clase).append($('<i>'), document.createTextNode(est.texto)),
        ),
      );
      $art.append($('<h3>').text(n.region));
      $art.append($('<p>').text(n.idNodo.toUpperCase() + ' · Pares: ' + (n.pares.join(', ') || '—')));
      $art.append(
        $('<dl>').append(
          $('<div>').append($('<dt>').text('LATENCIA'), $('<dd>').text(n.latenciaMs + ' ms')),
          $('<div>').append($('<dt>').text('CARGA'), $('<dd>').text(n.cargaPorcentaje + '%')),
        ),
      );
      $art.append(
        $('<div class="progress">').addClass(est.clase).append($('<i>').css('width', n.cargaPorcentaje + '%')),
      );
      $art.append(
        $('<small>').text('✓ ' + n.avataresSincronizados + ' avatares · ' + n.toursAlojados + ' tours activos'),
      );
      $art.append(
        $('<button type="button" class="sync-node-btn">')
          .attr('data-sync-nodo', n.idNodo)
          .prop('disabled', n.estado === 'FUERA_DE_SERVICIO')
          .text('Sincronizar nodo'),
      );
      $grid.append($art);
    });
  }

  function cargarNodos() {
    return RutaApi.get('/api/admin/nodos')
      .then(pintarNodos)
      .catch(function (err) {
        if (err.status === 401) window.location.replace('/');
      });
  }

  $('#grid-servidores').on('click', '[data-sync-nodo]', function () {
    const $btn = $(this).prop('disabled', true).text('Sincronizando…');
    const idNodo = $btn.attr('data-sync-nodo');
    RutaApi.post('/api/admin/nodos/' + encodeURIComponent(idNodo) + '/sincronizar')
      .then(function () {
        $('[data-red="estado-sync"]').text('Nodo ' + idNodo.toUpperCase() + ' sincronizado a las ' + horaActualTexto());
        cargarNodos();
      })
      .catch(function (err) {
        $('[data-red="estado-sync"]').text(err.message);
        $btn.prop('disabled', false).text('Sincronizar nodo');
      });
  });

  $('#btn-sincronizar-red').on('click', function () {
    const primero = estado.nodos.find(function (n) {
      return n.estado !== 'FUERA_DE_SERVICIO';
    });
    if (!primero) return;
    const $btn = $(this).prop('disabled', true).text('Sincronizando…');
    RutaApi.post('/api/admin/nodos/' + encodeURIComponent(primero.idNodo) + '/sincronizar')
      .then(function () {
        $('[data-red="estado-sync"]').text('Sincronización global completada a las ' + horaActualTexto());
        cargarNodos();
      })
      .finally(function () {
        $btn.prop('disabled', false).text('Sincronizar red');
      });
  });

  // ── Búsqueda global en header ────────────────────────────────────────────

  $('#busqueda-global').on('input', function () {
    const q = String($(this).val()).trim();
    $('#buscar-participantes').val(q).trigger('input');
    if (q) $('#v-participantes').prop('checked', true);
  });

  // ── Actualización periódica en tiempo real (AJAX polling cada 15 s) ──────

  function refrescarVistaActiva() {
    if (document.hidden || window.location.hash) return;
    if ($('#v-resumen').is(':checked')) cargarResumen();
    else if ($('#v-participantes').is(':checked')) cargarParticipantes();
    else if ($('#v-tours').is(':checked')) cargarTours();
    else if ($('#v-zonas').is(':checked')) cargarZonas();
    else if ($('#v-servidores').is(':checked')) cargarNodos();
  }

  $('input[name="vista"]').on('change', refrescarVistaActiva);

  // ── Sesión e inicialización ──────────────────────────────────────────────

  $('[data-accion="salir"]').on('click', function (evento) {
    evento.preventDefault();
    RutaApi.cerrarSesion();
  });

  RutaApi.exigirSesion({ tipo: 'GUIA' }).then(function (guia) {
    estado.guia = guia;
    $('[data-cuenta="iniciales"]').text(guia.avatar.iniciales);
    $('[data-cuenta="nombre"]').text(guia.nombre + ' ' + guia.apellido);
    $('[data-cuenta="especialidad"]').text(guia.especialidad || 'Guía de turista');

    Promise.all([cargarResumen(), cargarParticipantes(), cargarZonas(), cargarTours(), cargarNodos()]);
    setInterval(refrescarVistaActiva, 15000);
  });
});
