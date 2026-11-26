/**
 * Panel del guía: por ahora sólo protege la página (cuentas GUIA) y muestra al
 * guía autenticado. Los módulos de administración siguen siendo ilustrativos.
 */
$(function () {
  'use strict';

  $('[data-accion="salir"]').on('click', function (evento) {
    evento.preventDefault();
    RutaApi.cerrarSesion();
  });

  RutaApi.exigirSesion({ tipo: 'GUIA' }).then(function (guia) {
    $('[data-cuenta="iniciales"]').text(guia.avatar.iniciales);
    $('[data-cuenta="nombre"]').text(guia.nombre + ' ' + guia.apellido);
    $('[data-cuenta="especialidad"]').text(guia.especialidad || 'Guía de turista');
  });
});
