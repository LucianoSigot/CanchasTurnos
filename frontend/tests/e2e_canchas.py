"""Prueba E2E VISIBLE de microapp-canchas.
Requiere: simulador MP (node tests/mp-mock.mjs, :3098), backend :3040 (con `node seed_demo.js`) y frontend :5200.
Uso: SLOW=500 python3 tests/e2e_canchas.py      (HEADLESS=1 para sin ventana). Usa 3 logins.
"""
import os, re, random, string
from datetime import date, timedelta
from playwright.sync_api import sync_playwright, expect

URL = "http://localhost:5200"
SHOTS = os.path.join(os.path.dirname(__file__), "capturas"); os.makedirs(SHOTS, exist_ok=True)
letras = lambda n=5: "".join(random.choice(string.ascii_lowercase) for _ in range(n))
plata = lambda s: int(re.sub(r"\D", "", s))
ok = []
def paso(t): ok.append(t); print("✅", t)

def login(page, email, clave="demo1234"):
    page.goto(URL + "/login")
    page.get_by_label("Email").fill(email); page.get_by_label("Contraseña").fill(clave)
    page.keyboard.press("Enter"); page.wait_for_url(re.compile("/admin"))

def sin_desborde(page, donde):
    d = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    assert d <= 1, f"{donde}: se sale {d}px de costado"

with sync_playwright() as p:
    headless = bool(os.environ.get("HEADLESS"))
    browser = p.chromium.launch(headless=headless, slow_mo=0 if headless else int(os.environ.get("SLOW", 500)))
    ctx = browser.new_context(viewport={"width": 1366, "height": 860}, locale="es-AR", timezone_id="America/Argentina/Buenos_Aires")
    page = ctx.new_page()
    errores = []
    page.on("pageerror", lambda e: errores.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    manana = (date.today() + timedelta(days=1)).isoformat()

    # 1) landing
    page.goto(URL + "/")
    expect(page.get_by_role("heading", level=1)).to_contain_text("Chau cuaderno")
    expect(page.locator("[data-plan]")).to_have_count(3)
    page.get_by_role("button", name="Elegir Club").click()
    expect(page.get_by_role("dialog", name="Contacto")).to_be_visible()
    page.get_by_role("button", name="Cerrar").click()
    page.get_by_role("link", name="Probar como jugador").click()
    expect(page).to_have_url(URL + "/demo-padel")
    paso("Landing CanchasPro: planes, contacto y link a la demo")

    # 2) jugador reserva con seña y paga en Mercado Pago (simulado)
    jugador = f"Lucas {letras().capitalize()}"
    page.locator(f'[data-fecha="{manana}"]').click()
    cancha = page.get_by_role("region", name="Cancha 3")
    turno = cancha.locator("[data-turno]").last
    hora = turno.locator("div").first.inner_text()
    precio = plata(turno.locator("div").nth(1).inner_text())
    turno.click()
    modal = page.get_by_role("dialog", name="Reservar turno")
    modal.get_by_label("Agregar Alquiler de paleta").click(); modal.get_by_label("Agregar Alquiler de paleta").click()
    expect(modal.get_by_test_id("total")).to_have_text(f"${precio + 8000:,}".replace(",", "."))
    sena = plata(modal.get_by_test_id("sena").inner_text())
    assert sena == round((precio + 8000) * 0.3 / 100) * 100, sena
    modal.get_by_label("Nombre").fill(jugador); modal.get_by_label("WhatsApp").fill("2657" + str(random.randint(100000, 999999)))
    page.screenshot(path=f"{SHOTS}/01-reserva-modal.png")
    modal.get_by_role("button", name=re.compile("Pagar seña")).click()
    page.wait_for_url(re.compile(r"localhost:3098/checkout"))
    expect(page.get_by_text("SIMULADO")).to_be_visible()
    page.get_by_role("button", name="Pagar", exact=True).click()
    page.wait_for_url(re.compile(r"/reserva/"))
    expect(page.get_by_test_id("estado")).to_have_text("¡Turno confirmado!")
    expect(page.get_by_test_id("pagado")).to_have_text(f"${sena:,}".replace(",", "."))
    expect(page.get_by_test_id("saldo")).to_have_text(f"${precio + 8000 - sena:,}".replace(",", "."))
    page.screenshot(path=f"{SHOTS}/02-ticket-confirmado.png", full_page=True)
    paso(f"Jugador reserva Cancha 3 {hora} + 2 paletas y paga la seña {sena} en Mercado Pago → confirmado")

    page.goto(URL + "/demo-padel"); page.locator(f'[data-fecha="{manana}"]').click()
    expect(page.get_by_role("region", name="Cancha 3").get_by_label(f"{hora} ocupado")).to_be_visible()
    paso("El turno pagado aparece ocupado para los demás")

    # 3) pago rechazado: queda esperando seña y el jugador cancela → se libera
    turno2 = page.get_by_role("region", name="Cancha 4").locator("[data-turno]").last
    hora2 = turno2.locator("div").first.inner_text(); turno2.click()
    m2 = page.get_by_role("dialog", name="Reservar turno")
    m2.get_by_label("Nombre").fill("Pedro Rechazo"); m2.get_by_label("WhatsApp").fill("2657444555")
    m2.get_by_role("button", name=re.compile("Pagar seña")).click()
    page.wait_for_url(re.compile(r"localhost:3098/checkout"))
    page.get_by_role("button", name="Rechazar pago").click()
    page.wait_for_url(re.compile(r"/reserva/"))
    expect(page.get_by_test_id("estado")).to_have_text("Falta pagar la seña")
    page.get_by_role("button", name="Cancelar reserva").click()
    page.get_by_role("button", name="Sí, cancelar").click()
    expect(page.get_by_test_id("estado")).to_have_text("Reserva cancelada")
    page.get_by_role("link", name="Reservar otro turno").click()
    page.locator(f'[data-fecha="{manana}"]').click()
    expect(page.get_by_role("region", name="Cancha 4").get_by_role("button", name=re.compile(hora2))).to_be_visible()
    paso("Pago rechazado → 'Falta pagar la seña' → el jugador cancela → el turno vuelve a estar libre")

    # 4) club sin seña (fútbol 5): confirma directo
    page.goto(URL + "/demo-futbol"); page.locator(f'[data-fecha="{manana}"]').click()
    page.locator("[data-turno]").last.click()
    m3 = page.get_by_role("dialog", name="Reservar turno")
    expect(m3.get_by_test_id("sena")).to_have_count(0)
    m3.get_by_label("Nombre").fill("Los Pibes"); m3.get_by_label("WhatsApp").fill("2657111000")
    m3.get_by_role("button", name="Confirmar reserva").click()
    expect(page.get_by_test_id("estado")).to_have_text("¡Turno confirmado!")
    paso("Fútbol 5 sin seña: la reserva se confirma al instante")

    # 5) panel del club: cobrar el turno con bebidas
    login(page, "demo-padel@canchas.local")
    page.get_by_label("Elegir fecha").fill(manana)
    celda = page.get_by_role("button", name=re.compile(jugador))
    celda.click()
    hoja = page.get_by_role("dialog", name=jugador)
    expect(hoja.get_by_test_id("cobrado")).to_have_text(f"${sena:,}".replace(",", "."))
    hoja.get_by_label("Producto", exact=True).select_option(label="Gatorade · $2.800")
    hoja.get_by_label("Cantidad", exact=True).fill("2")
    hoja.get_by_role("button", name="Agregar producto").click()
    a_cobrar = precio + 8000 - sena + 5600
    expect(hoja.get_by_test_id("a-cobrar")).to_have_text(f"${a_cobrar:,}".replace(",", "."))
    page.screenshot(path=f"{SHOTS}/03-panel-cobro.png")
    hoja.get_by_role("button", name=re.compile("Cobrar")).click()
    expect(hoja.get_by_text(re.compile("Jugada"))).to_be_visible()
    hoja.get_by_role("button", name="Cerrar").click()
    paso(f"Club: suma 2 Gatorade a la cuenta y cobra el saldo ${a_cobrar:,} → turno jugado")

    libre = page.locator("[data-celda]:not([disabled])", has=page.locator("svg")).filter(has_not_text=re.compile("[A-Za-z]")).first
    libre.click()
    nueva = page.get_by_role("dialog", name="Nueva reserva")
    nueva.get_by_label("Nombre del jugador").fill("Cliente Mostrador")
    nueva.get_by_role("button", name="Guardar reserva").click()
    expect(page.get_by_role("button", name=re.compile("Cliente Mostrador"))).to_be_visible()
    page.screenshot(path=f"{SHOTS}/04-grilla.png", full_page=True)
    paso("Club: carga una reserva de mostrador desde la grilla")

    # 6) turnos fijos
    page.get_by_title("Fijos").click()
    page.get_by_label("Cancha", exact=True).select_option(label="Cancha 4")
    page.get_by_label("Día").select_option(label="Sábado")
    page.get_by_label("Hora").select_option("21:30")
    page.get_by_label("Nombre del fijo").fill("Grupo Sabado Prueba")
    page.get_by_role("button", name="Crear turno fijo").click()
    expect(page.get_by_role("status")).to_contain_text("fechas agendadas")
    expect(page.get_by_test_id("fijo").filter(has_text="Grupo Sabado Prueba")).to_be_visible()
    page.get_by_role("button", name="Dar de baja Grupo Sabado Prueba").click()
    expect(page.get_by_test_id("fijo").filter(has_text="Grupo Sabado Prueba")).to_have_count(0)
    paso("Turno fijo semanal: se crea (agenda 8 semanas) y se da de baja")

    # 7) caja
    page.get_by_title("Caja").click()
    page.get_by_label("Hasta").fill(manana)
    expect(page.locator("[data-testid=caja-extras]")).not_to_have_text("$0")
    antes = plata(page.get_by_test_id("caja-extras").inner_text())
    page.get_by_label("Producto a vender").select_option(label="Agua 500ml · $1.500")
    page.get_by_label("Cantidad vendida").fill("2")
    page.get_by_role("button", name="Registrar venta").click()
    expect(page.get_by_test_id("caja-extras")).to_have_text(f"${antes + 3000:,}".replace(",", "."))
    page.screenshot(path=f"{SHOTS}/05-caja.png", full_page=True)
    paso("Caja: facturación por cancha + venta de mostrador de 2 aguas")

    # 8) configuración: producto de alquiler nuevo aparece al reservar; cancha nueva respeta el plan
    page.get_by_title("Club").click()
    page.get_by_label("Nombre del producto").fill("Grip nuevo")
    page.get_by_label("Precio del producto").fill("1500")
    page.get_by_label("Tipo de producto").select_option("alquiler")
    page.get_by_role("button", name="Agregar producto").click()
    expect(page.get_by_test_id("producto").filter(has_text="Grip nuevo")).to_be_visible()
    page.get_by_label("Nombre de la cancha nueva").fill("Cancha 5")
    page.get_by_role("button", name="Agregar cancha").click()
    expect(page.get_by_test_id("cancha")).to_have_count(5)
    page.get_by_label("Nombre de la cancha nueva").fill("Cancha 6")
    page.get_by_role("button", name="Agregar cancha").click()
    expect(page.get_by_role("status")).to_contain_text("hasta 5 canchas")
    page.get_by_role("button", name="Dar de baja Cancha 5").click()
    expect(page.get_by_test_id("cancha")).to_have_count(4)
    page.goto(URL + "/demo-padel"); page.locator(f'[data-fecha="{manana}"]').click()
    page.locator("[data-turno]").last.click()
    expect(page.get_by_role("dialog", name="Reservar turno").get_by_text("Grip nuevo")).to_be_visible()
    page.keyboard.press("Escape")
    page.goto(URL + "/admin"); page.get_by_title("Club").click()
    page.get_by_role("button", name="Borrar Grip nuevo").click()
    paso("Config: producto de alquiler nuevo aparece al reservar; el plan Club frena la 6ª cancha")
    ctx.clear_cookies()

    # 9) superadmin
    login(page, "admin@canchas.local", "Admin-2026!")
    slug = "club-" + letras()
    f = page.get_by_role("form", name="Nuevo club")
    f.get_by_label("Nombre del club").fill("Club Prueba"); f.get_by_label("Link").fill(slug)
    f.get_by_label("Email del dueño").fill(f"{slug}@t.com"); f.get_by_label("Contraseña inicial").fill("Clave-2026")
    f.get_by_role("button", name=re.compile("Dar de alta")).click()
    club = page.get_by_test_id("club").filter(has_text=slug)
    expect(club).to_contain_text("2 canchas")
    club.get_by_role("button", name="Suspender").click()
    expect(club).to_contain_text("Suspendido")
    page.goto(f"{URL}/{slug}")
    expect(page.get_by_role("heading", name="Club no encontrado")).to_be_visible()
    paso("SuperAdmin: alta de club (con 2 canchas de arranque) y suspensión → su página deja de estar online")
    ctx.clear_cookies()

    # 10) celular
    movil = browser.new_context(**p.devices["iPhone 13"], locale="es-AR")
    m = movil.new_page(); m.on("pageerror", lambda e: errores.append(str(e)))
    m.goto(URL + "/demo-padel"); sin_desborde(m, "club")
    m.locator(f'[data-fecha="{manana}"]').click()
    m.locator("[data-turno]").first.click(); sin_desborde(m, "modal")
    m.get_by_role("button", name="Cerrar").click()
    login(m, "demo-padel@canchas.local"); sin_desborde(m, "panel")
    for t in ["Fijos", "Caja", "Club"]:
        m.get_by_role("button", name=t).last.click(); m.wait_for_timeout(500); sin_desborde(m, t)
    m.screenshot(path=f"{SHOTS}/06-celular-club.png", full_page=True)
    paso("Celular: página del club, modal y panel sin desbordes")
    movil.close()

    assert not errores, errores
    browser.close()
print(f"\n{len(ok)} pruebas OK · capturas en {SHOTS}")
