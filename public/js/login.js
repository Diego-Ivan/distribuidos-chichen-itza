/**
 * Pantalla de acceso: inicio de sesión (con selección de perfil) y registro.
 */
$(function () {
  'use strict';

  const $login = $('#login-form');
  const $registro = $('#registro-form');

  /** Alterna entre ambos formularios según el fragmento de la URL (#registro / #acceso). */
  function mostrarFormulario() {
    const enRegistro = window.location.hash === '#registro';
    $login.prop('hidden', enRegistro);
    $registro.prop('hidden', !enRegistro);
    document.title = enRegistro ? 'RutaSagrada — Crear cuenta' : 'RutaSagrada — Iniciar sesión';
    (enRegistro ? $registro.find('[name="nombre"]') : $login.find('[name="correo"]')).trigger('focus');
  }
  $(window).on('hashchange', mostrarFormulario);
  if (window.location.hash === '#registro') mostrarFormulario();

  /** Primer campo vacío o con formato inválido, validado en el cliente antes de llamar a la API. */
  function validarEnCliente($form) {
    let error = null;
    $form.find('input[required]').each(function () {
      if (this.checkValidity()) return;
      const nombre = $(this).closest('label').contents().first().text().trim();
      error = {
        field: this.name,
        message: this.validity.valueMissing
          ? 'Completa el campo "' + nombre + '".'
          : this.validity.typeMismatch
            ? 'Escribe un correo electrónico válido.'
            : this.validity.tooShort
              ? 'La contraseña debe tener al menos ' + this.minLength + ' caracteres.'
              : 'Revisa el campo "' + nombre + '".',
      };
      return false;
    });
    return error;
  }

  /** @param {JQuery} $form @param {boolean} ocupado */
  function enviando($form, ocupado) {
    $form.find('button[type="submit"]').prop('disabled', ocupado);
    $form.attr('aria-busy', String(ocupado));
  }

  $login.on('submit', function (evento) {
    evento.preventDefault();
    RutaApi.limpiarErrores($login);

    const perfil = $('#rol-guia').is(':checked')
      ? 'guia'
      : $('#rol-participante').is(':checked')
        ? 'participante'
        : null;
    if (!perfil) {
      RutaApi.mostrarError($login, { message: 'Selecciona cómo participarás hoy: participante o guía.' });
      return;
    }
    const errorLocal = validarEnCliente($login);
    if (errorLocal) return RutaApi.mostrarError($login, errorLocal);

    enviando($login, true);
    RutaApi.post('/api/auth/login', {
      correo: $login.find('[name="correo"]').val(),
      password: $login.find('[name="password"]').val(),
      recordar: $login.find('[name="recordar"]').is(':checked'),
      perfil: perfil,
    })
      .then(function (r) {
        window.location.assign(r.redirect);
      })
      .catch(function (error) {
        enviando($login, false);
        RutaApi.mostrarError($login, error);
      });
  });

  $registro.on('submit', function (evento) {
    evento.preventDefault();
    RutaApi.limpiarErrores($registro);
    const errorLocal = validarEnCliente($registro);
    if (errorLocal) return RutaApi.mostrarError($registro, errorLocal);

    enviando($registro, true);
    RutaApi.post('/api/auth/register', {
      nombre: $registro.find('[name="nombre"]').val(),
      apellido: $registro.find('[name="apellido"]').val(),
      correo: $registro.find('[name="correo"]').val(),
      password: $registro.find('[name="password"]').val(),
      idioma: $registro.find('[name="idioma"]').val(),
      zonaHoraria: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })
      .then(function (r) {
        window.location.assign(r.redirect);
      })
      .catch(function (error) {
        enviando($registro, false);
        RutaApi.mostrarError($registro, error);
      });
  });
});
