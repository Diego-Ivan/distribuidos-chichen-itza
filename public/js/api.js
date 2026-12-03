/**
 * Cliente AJAX de RutaSagrada (capa de presentación → capa lógica).
 * Envuelve $.ajax de jQuery en promesas nativas y normaliza los errores de la API
 * al formato { status, code, message, field }.
 */
(function (window, $) {
  'use strict';

  /** @param {JQuery.jqXHR} xhr */
  function normalizarError(xhr) {
    const error = xhr.responseJSON && xhr.responseJSON.error;
    if (error) return { status: xhr.status, ...error };
    if (xhr.status === 0) {
      return { status: 0, code: 'SIN_CONEXION', message: 'No se pudo conectar con el servidor. Revisa tu conexión.' };
    }
    return { status: xhr.status, code: 'ERROR_INESPERADO', message: 'Ocurrió un error inesperado. Inténtalo de nuevo.' };
  }

  /**
   * @param {'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'} method
   * @param {string} url
   * @param {object} [datos]  query string (GET) o cuerpo JSON (POST/PATCH/PUT)
   */
  function peticion(method, url, datos) {
    return new Promise(function (resolve, reject) {
      $.ajax({
        url: url,
        method: method,
        dataType: 'json',
        cache: false,
        ...(method === 'GET'
          ? { data: datos }
          : datos === undefined
            ? {}
            : { contentType: 'application/json', data: JSON.stringify(datos) }),
      })
        .done(function (respuesta) {
          resolve(respuesta);
        })
        .fail(function (xhr) {
          // 204 sin cuerpo puede llegar como "parsererror" con dataType json.
          if (xhr.status === 204) return resolve(null);
          reject(normalizarError(xhr));
        });
    });
  }

  const RutaApi = {
    get: function (url, query) {
      return peticion('GET', url, query);
    },
    post: function (url, cuerpo) {
      return peticion('POST', url, cuerpo);
    },
    patch: function (url, cuerpo) {
      return peticion('PATCH', url, cuerpo);
    },
    del: function (url) {
      return peticion('DELETE', url);
    },

    /**
     * Guardia de sesión para las páginas protegidas. Si no hay sesión vuelve al
     * acceso; si el tipo de cuenta no corresponde, redirige a su portal.
     * @param {{ tipo?: 'GUIA' | 'PARTICIPANTE' }} [opciones]
     */
    exigirSesion: function (opciones) {
      const tipo = opciones && opciones.tipo;
      return RutaApi.get('/api/auth/me').then(
        function (r) {
          if (tipo === 'GUIA' && r.participante.tipo !== 'GUIA') {
            window.location.replace('/participante.html');
            return new Promise(function () {});
          }
          return r.participante;
        },
        function (error) {
          if (error.status === 401) {
            window.location.replace('/');
            return new Promise(function () {});
          }
          throw error;
        },
      );
    },

    cerrarSesion: function () {
      return RutaApi.post('/api/auth/logout').finally(function () {
        window.location.replace('/');
      });
    },

    /**
     * Muestra los errores de validación junto al campo y mueve el foco a él (WCAG 3.3.1).
     * @param {JQuery} $form
     * @param {{ message: string, field?: string }} error
     */
    mostrarError: function ($form, error) {
      RutaApi.limpiarErrores($form);
      const $campo = error.field ? $form.find('[name="' + error.field + '"]') : $();
      if ($campo.length) {
        const id = 'error-' + $form.attr('id') + '-' + error.field;
        $campo
          .attr({ 'aria-invalid': 'true', 'aria-errormessage': id })
          .closest('label')
          .append($('<small class="field-error">').attr('id', id).text(error.message));
        $campo.trigger('focus');
      } else {
        $form.find('.form-error').text(error.message).prop('hidden', false);
      }
    },

    /** @param {JQuery} $form */
    limpiarErrores: function ($form) {
      $form.find('.form-error').prop('hidden', true).text('');
      $form.find('.field-error').remove();
      $form.find('[aria-invalid]').removeAttr('aria-invalid aria-errormessage');
    },
  };

  window.RutaApi = RutaApi;
})(window, jQuery);
