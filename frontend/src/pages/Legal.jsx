// Términos y Condiciones / Política de Privacidad de CanchasPro.
// Completá tus datos en el .env del frontend: VITE_LEGAL_NOMBRE, VITE_LEGAL_CUIT, VITE_LEGAL_EMAIL, VITE_LEGAL_CIUDAD.
// Es un modelo base: conviene que lo revise un abogado antes de vender.
import { useEffect } from 'react';
import { Link } from 'react-router-dom';

const env = import.meta.env;
const falta = (q) => <mark style={{ background: '#fff3a3', padding: '0 4px', borderRadius: 4 }}>[completar: {q}]</mark>;
const RESP = {
  nombre: env.VITE_LEGAL_NOMBRE || falta('tu nombre o razón social'),
  cuit: env.VITE_LEGAL_CUIT || falta('CUIT'),
  email: env.VITE_LEGAL_EMAIL || falta('email de contacto'),
  ciudad: env.VITE_LEGAL_CIUDAD || falta('ciudad y provincia'),
};
const C = {"prod": "CanchasPro", "color": "#1f4fd1", "negocio": "club o complejo", "negocios": "clubes y complejos deportivos", "finales": "jugadores que reservan", "datos_finales": "nombre y teléfono; cancha, día y horario; seña pagada y extras", "extra": [["Pagos de señas y devoluciones", ["Las señas se cobran con Mercado Pago, directamente en la cuenta del club. Nunca vemos ni guardamos datos de tarjetas.", "Si una reserva con seña se cancela dentro del plazo que fija el club (o la cancela el club), la seña se devuelve automáticamente por Mercado Pago al mismo medio de pago. Los plazos de acreditación dependen de Mercado Pago y del banco."]]]};
const ACTUALIZADO = '13 de noviembre de 2026';

const S = {
  pagina: { minHeight: '100vh', background: '#f7f7f5', color: '#1f2328', padding: '40px 16px', fontFamily: 'inherit' },
  hoja: { maxWidth: 760, margin: '0 auto', background: '#fff', borderRadius: 20, padding: 'clamp(20px, 5vw, 48px)', boxShadow: '0 4px 24px rgba(0,0,0,.06)', lineHeight: 1.65, fontSize: 16 },
  h1: { fontSize: 'clamp(28px, 6vw, 40px)', lineHeight: 1.1, margin: '8px 0 4px', color: '#111' },
  h2: { fontSize: 20, margin: '28px 0 8px', color: C.color },
  chico: { color: '#6b7280', fontSize: 14 },
  link: { color: C.color, fontWeight: 600 },
};

function Seccion({ titulo, children }) { return <section><h2 style={S.h2}>{titulo}</h2>{children}</section> }
const Lista = ({ items }) => <ul style={{ paddingLeft: 22, margin: 0, listStyle: 'disc' }}>{items.map((t, i) => <li key={i} style={{ marginBottom: 6 }}>{t.replace(/\{PROD\}/g, C.prod)}</li>)}</ul>;

function Terminos() {
  return <>
    <Seccion titulo="1. Quiénes somos">
      <p>{C.prod} es un servicio en línea para {C.negocios}, prestado por {RESP.nombre} (CUIT {RESP.cuit}), con domicilio en {RESP.ciudad}, República Argentina. Contacto: {RESP.email}.</p>
    </Seccion>
    <Seccion titulo="2. El servicio">
      <p>{C.prod} se ofrece como suscripción mensual ("software como servicio"). Al contratar un plan, el {C.negocio} obtiene una cuenta para usar las funciones de ese plan mientras la suscripción esté al día. Podemos mejorar o cambiar funciones; si un cambio reduce algo importante de tu plan, te avisamos con anticipación.</p>
    </Seccion>
    <Seccion titulo="3. Prueba gratis, pagos y cancelación">
      <Lista items={[
        'Los planes nuevos pueden incluir 14 días de prueba sin cargo.',
        'El abono es mensual y por adelantado. Los precios en pesos pueden actualizarse; te avisamos antes de que el cambio se aplique.',
        'Los clientes del exterior pueden pagar en dólares por transferencia, coordinando con nosotros.',
        'Podés cancelar cuando quieras: el servicio sigue activo hasta el final del período pagado y no se cobran meses siguientes. No hay reintegros por meses parciales.',
        'Si el pago se atrasa, la cuenta puede suspenderse después de unos días de gracia. Tus datos se conservan y la cuenta se reactiva al regularizar el pago.',
      ]} />
    </Seccion>
    <Seccion titulo="4. Tu cuenta y tus clientes">
      <Lista items={[
        'Sos responsable de mantener seguras tus contraseñas y de lo que se haga con tu cuenta.',
        'Los datos que cargás (tus clientes, precios, contenidos) son tuyos. Vos sos responsable de tenerlos legítimamente y de usarlos conforme a la ley.',
        ...(C.finales ? [`Frente a tus ${C.finales}, ${C.prod} es solo la herramienta: los acuerdos de precios, cancelaciones y servicios son entre vos y ellos.`] : []),
        'No se permite usar el servicio para actividades ilegales, enviar spam ni intentar acceder a cuentas ajenas.',
      ]} />
    </Seccion>
    {C.extra.map(([t, items]) => <Seccion key={t} titulo={t}><Lista items={items} /></Seccion>)}
    <Seccion titulo="Disponibilidad y responsabilidad">
      <p>Trabajamos para que {C.prod} funcione siempre y hacemos copias de seguridad, pero no podemos garantizar un servicio sin interrupciones. No somos responsables por daños indirectos o lucro cesante. Nuestra responsabilidad máxima se limita a lo que pagaste en los últimos 3 meses.</p>
    </Seccion>
    <Seccion titulo="Cambios y ley aplicable">
      <p>Si modificamos estos términos te lo informamos en la plataforma. Rigen las leyes de la República Argentina, incluida la Ley 24.240 de Defensa del Consumidor cuando corresponda. Para cualquier conflicto son competentes los tribunales ordinarios de {RESP.ciudad}.</p>
    </Seccion>
  </>;
}

function Privacidad() {
  return <>
    <Seccion titulo="Responsable de los datos">
      <p>{RESP.nombre} (CUIT {RESP.cuit}), {RESP.ciudad}. Contacto para temas de privacidad: {RESP.email}.</p>
      {C.finales && <p>Cada {C.negocio} que usa {C.prod} es responsable de los datos de sus {C.finales}; nosotros los guardamos y procesamos por cuenta de ellos, solo para prestar el servicio.</p>}
    </Seccion>
    <Seccion titulo="Qué datos guardamos">
      <Lista items={[
        `De quienes contratan ${C.prod}: nombre, email, teléfono, datos del ${C.negocio} y del plan, y el historial de pagos de la suscripción.`,
        ...(C.finales ? [`De los ${C.finales}: ${C.datos_finales}.`] : []),
        'Datos técnicos mínimos para seguridad (por ejemplo, registros de acceso para prevenir abusos).',
      ]} />
    </Seccion>
    <Seccion titulo="Para qué los usamos">
      <Lista items={[
        'Para prestar el servicio: mostrar disponibilidad, registrar reservas o turnos, enviar recordatorios y emitir comprobantes.',
        'Para cobrar la suscripción y dar soporte.',
        'No vendemos ni alquilamos datos personales, ni los usamos para publicidad de terceros.',
      ]} />
    </Seccion>
    {C.extra.map(([t, items]) => <Seccion key={t} titulo={t}><Lista items={items} /></Seccion>)}
    <Seccion titulo="Con quién se comparten">
      <Lista items={[
        'Mercado Pago, para procesar pagos. Nunca vemos ni guardamos datos de tarjetas.',
        'WhatsApp, solo cuando vos o el negocio eligen enviar un mensaje desde la plataforma.',
        'Proveedores de hosting donde funcionan los servidores, con medidas de seguridad adecuadas.',
        'Autoridades, solo si una ley u orden judicial lo exige.',
      ]} />
    </Seccion>
    <Seccion titulo="Cookies">
      <p>Usamos solo una cookie necesaria para mantener la sesión iniciada en el panel. No usamos cookies de publicidad.</p>
    </Seccion>
    <Seccion titulo="Seguridad y conservación">
      <p>Las contraseñas se guardan cifradas, las conexiones viajan por HTTPS y los datos de pago sensibles (como tokens de Mercado Pago) se guardan cifrados. Conservamos los datos mientras la cuenta esté activa; si se da de baja, se eliminan dentro de los 90 días, salvo lo que una ley obligue a conservar.</p>
    </Seccion>
    <Seccion titulo="Tus derechos">
      <p>Podés pedir acceso, rectificación, actualización o supresión de tus datos escribiendo a {RESP.email}. Respondemos dentro de los plazos de la Ley 25.326 (10 días corridos para acceso y 5 días hábiles para rectificación o supresión).</p>
      <p style={S.chico}>El titular de los datos personales tiene la facultad de ejercer el derecho de acceso a los mismos en forma gratuita a intervalos no inferiores a seis meses, salvo que se acredite un interés legítimo al efecto conforme lo establecido en el artículo 14, inciso 3 de la Ley Nº 25.326. La AGENCIA DE ACCESO A LA INFORMACIÓN PÚBLICA, en su carácter de Órgano de Control de la Ley N° 25.326, tiene la atribución de atender las denuncias y reclamos que interpongan quienes resulten afectados en sus derechos por incumplimiento de las normas vigentes en materia de protección de datos personales.</p>
    </Seccion>
  </>;
}

export default function Legal({ tipo }) {
  const terminos = tipo === 'terminos';
  const titulo = terminos ? 'Términos y Condiciones' : 'Política de Privacidad';
  useEffect(() => { document.title = `${titulo} · ${C.prod}`; window.scrollTo(0, 0) }, [titulo]);
  return (
    <div style={S.pagina}>
      <article style={S.hoja}>
        <Link to="/" style={{ ...S.link, fontSize: 14 }}>← {C.prod}</Link>
        <h1 style={S.h1}>{titulo}</h1>
        <p style={S.chico}>Última actualización: {ACTUALIZADO}</p>
        {terminos ? <Terminos /> : <Privacidad />}
        <p style={{ ...S.chico, marginTop: 32 }}>
          {terminos ? <Link to="/privacidad" style={S.link}>Ver la Política de Privacidad</Link> : <Link to="/terminos" style={S.link}>Ver los Términos y Condiciones</Link>}
        </p>
      </article>
    </div>
  );
}
