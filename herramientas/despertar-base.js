// Hace una consulta minima a la base de Supabase, igual que la web.
//
// La corre GitHub cada dos dias (.github/workflows/mantener-activa.yml):
// los proyectos gratuitos de Supabase se pausan solos despues de 7 dias sin
// ninguna consulta, y con esto nunca llegan a 7. Si la base no responde,
// termina con error y GitHub manda un mail avisando.
//
// Usa la misma direccion y clave publica que la web (public/js/config.js):
// no necesita contrasenas ni secretos.
//
//   node herramientas/despertar-base.js
//   SUPABASE_URL=http://localhost:54321 node herramientas/despertar-base.js   (pruebas)

const fs = require('fs');
const path = require('path');

const ESPERA_MS = 30000;
const INTENTOS = 3;

function leerConfig() {
  const texto = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'config.js'), 'utf8');
  const url = (texto.match(/url:\s*'([^']*)'/) || [])[1];
  const clave = (texto.match(/clave:\s*'([^']*)'/) || [])[1];
  return {
    url: String(process.env.SUPABASE_URL || url || '').trim().replace(/\/+$/, '').replace(/\/rest\/v1$/i, ''),
    clave: String(process.env.SUPABASE_CLAVE || clave || '').trim()
  };
}

async function consultar({ url, clave }) {
  const respuesta = await fetch(`${url}/rest/v1/rpc/version_esquema`, {
    method: 'POST',
    headers: { apikey: clave, Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(ESPERA_MS)
  });
  const cuerpo = await respuesta.text();
  if (!respuesta.ok) {
    const error = new Error(`la base respondio ${respuesta.status}: ${cuerpo.slice(0, 300)}`);
    error.status = respuesta.status;
    throw error;
  }
  const version = Number(JSON.parse(cuerpo));
  if (!Number.isFinite(version)) throw new Error(`respuesta inesperada: ${cuerpo.slice(0, 300)}`);
  return version;
}

(async () => {
  const config = leerConfig();
  if (!config.url || !config.clave) {
    console.error('Falta la direccion o la clave en public/js/config.js.');
    process.exit(1);
  }

  let ultimo;
  for (let intento = 1; intento <= INTENTOS; intento += 1) {
    try {
      const version = await consultar(config);
      console.log(`La base responde (version ${version}). Queda activa.`);
      return;
    } catch (error) {
      ultimo = error;
      // "fetch failed" solo no dice nada: la causa real (DNS, conexion) viene adentro.
      const causa = error.cause ? ` (${error.cause.code || ''} ${error.cause.message || ''})`.replace('( ', '(') : '';
      if (causa) error.message += causa;
      console.log(`Intento ${intento}: ${error.message}`);
      if (intento < INTENTOS) await new Promise((r) => setTimeout(r, 20000));
    }
  }

  console.error(
    `\nLA BASE NO RESPONDE (${ultimo.message}).\n` +
      'Lo mas probable es que Supabase la haya pausado. Para reactivarla:\n' +
      '  1. Entrar a https://supabase.com/dashboard con la cuenta de la concesionaria.\n' +
      '  2. Abrir el proyecto (dice "Paused").\n' +
      '  3. Tocar "Restore project" y esperar unos minutos.\n' +
      'No se pierde nada: los datos y los archivos quedan como estaban.'
  );
  process.exit(1);
})();
