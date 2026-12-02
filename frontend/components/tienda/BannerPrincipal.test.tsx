import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BannerPrincipal, DURACION_IMAGEN_MS, ESPERA_ATASCO_MS, ESPERA_VIDEO_MS, type MensajeBanner, esConexionLenta } from "@/components/tienda/BannerPrincipal";

const CREDITO = { autor: "Autor", licencia: "Dominio público", url: "https://commons.wikimedia.org/x" };
const MENSAJES: MensajeBanner[] = [
  {
    titulo: "Frescura",
    texto: "uno",
    medio: { tipo: "video", fuentes: [{ src: "/carrusel/a.webm", type: "video/webm" }, { src: "/carrusel/a.mp4", type: "video/mp4" }], poster: "/carrusel/a.webp", alt: "Hongos", credito: CREDITO },
  },
  { titulo: "Locales", texto: "dos", medio: { tipo: "imagen", src: "/editorial/b.webp", alt: "Puesto", credito: CREDITO } },
  { titulo: "Temporada", texto: "tres", medio: { tipo: "imagen", src: "/editorial/c.webp", alt: "Papas", credito: CREDITO } },
  {
    titulo: "Hogar",
    texto: "cuatro",
    medio: { tipo: "video", fuentes: [{ src: "/carrusel/d.mp4", type: "video/mp4" }], poster: "/carrusel/d.webp", alt: "Verduras", credito: CREDITO },
  },
];

const region = () => screen.getByRole("region", { name: "Mensajes del mercado" });
const titulo = () => within(region()).getByRole("heading", { level: 2 });
const video = () => region().querySelector("video");
const avanzar = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const reproduce = () => fireEvent.playing(video()!);

let play: ReturnType<typeof vi.fn>;
let pause: ReturnType<typeof vi.fn>;

function movimientoReducido(activo: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({ matches: activo, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as typeof window.matchMedia;
}
function conexion(c: Record<string, unknown> | undefined) {
  Object.defineProperty(navigator, "connection", { value: c, configurable: true });
}

beforeEach(() => {
  vi.useFakeTimers();
  movimientoReducido(false);
  conexion(undefined);
  play = vi.fn().mockResolvedValue(undefined);
  pause = vi.fn();
  HTMLMediaElement.prototype.play = play as unknown as typeof HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.pause = pause as unknown as typeof HTMLMediaElement.prototype.pause;
});
afterEach(() => {
  vi.useRealTimers();
  conexion(undefined);
});

describe("BannerPrincipal · carrusel con video e imágenes (spec 007; WCAG 2.2.2)", () => {
  it("el video va sin sonido, en línea y con su póster; solo se monta el de la diapositiva activa", () => {
    render(<BannerPrincipal mensajes={MENSAJES} />);
    const v = video()!;
    expect(v).toBeInTheDocument();
    expect(v.muted).toBe(true);
    expect(v).toHaveAttribute("playsinline");
    expect(v).toHaveAttribute("poster", "/carrusel/a.webp");
    expect(Array.from(v.querySelectorAll("source")).map((s) => s.getAttribute("type"))).toEqual(["video/webm", "video/mp4"]);
    expect(region().querySelectorAll("video")).toHaveLength(1);
    expect(play).toHaveBeenCalled();
  });

  it("el video avanza al terminar (no por tiempo) y la imagen fija dura 6 s", () => {
    render(<BannerPrincipal mensajes={MENSAJES} />);
    reproduce();
    avanzar(60_000); // un video largo no se corta por tiempo
    expect(titulo()).toHaveTextContent("Frescura");
    fireEvent.ended(video()!);
    expect(titulo()).toHaveTextContent("Locales");
    expect(DURACION_IMAGEN_MS).toBeGreaterThanOrEqual(5000);
    expect(DURACION_IMAGEN_MS).toBeLessThanOrEqual(7000);
    avanzar(DURACION_IMAGEN_MS - 100);
    expect(titulo()).toHaveTextContent("Locales");
    avanzar(100);
    expect(titulo()).toHaveTextContent("Temporada");
    avanzar(DURACION_IMAGEN_MS);
    expect(titulo()).toHaveTextContent("Hogar");
    reproduce();
    fireEvent.ended(video()!);
    expect(titulo()).toHaveTextContent("Frescura"); // vuelve al primero
  });

  it("la transición es un fundido: la diapositiva activa es opaca y las demás, transparentes e inertes", () => {
    render(<BannerPrincipal mensajes={MENSAJES} />);
    const diapositivas = within(region()).getAllByRole("group", { hidden: true });
    expect(diapositivas[0]).toHaveClass("opacity-100");
    expect(diapositivas[1]).toHaveClass("opacity-0");
    expect(diapositivas[1]).toHaveAttribute("inert");
    expect(diapositivas[1]).toHaveClass("transition-opacity");
    fireEvent.click(screen.getByRole("button", { name: "Mensaje siguiente" }));
    expect(within(region()).getAllByRole("group", { hidden: true })[1]).toHaveClass("opacity-100");
  });

  it("«Pausar» detiene el video y el avance; «Reanudar» los retoma", () => {
    render(<BannerPrincipal mensajes={MENSAJES} />);
    reproduce();
    fireEvent.click(screen.getByRole("button", { name: "Pausar el carrusel" }));
    expect(pause).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Mensaje siguiente" })); // a una imagen
    avanzar(DURACION_IMAGEN_MS * 3);
    expect(titulo()).toHaveTextContent("Locales");
    fireEvent.click(screen.getByRole("button", { name: "Reanudar el carrusel" }));
    avanzar(DURACION_IMAGEN_MS);
    expect(titulo()).toHaveTextContent("Temporada");
  });

  it("si el usuario interactúa (puntero o foco dentro) se pausa el video y no avanza", () => {
    render(<BannerPrincipal mensajes={MENSAJES} />);
    reproduce();
    pause.mockClear();
    fireEvent.mouseEnter(region());
    expect(pause).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Mensaje siguiente" }));
    avanzar(DURACION_IMAGEN_MS * 3);
    expect(titulo()).toHaveTextContent("Locales");
    fireEvent.mouseLeave(region());
    avanzar(DURACION_IMAGEN_MS);
    expect(titulo()).toHaveTextContent("Temporada");
  });

  describe("respaldo a imagen", () => {
    it("el video no empieza a tiempo → se muestra su póster y el carrusel sigue su curso", () => {
      render(<BannerPrincipal mensajes={MENSAJES} />);
      expect(video()).toBeInTheDocument();
      avanzar(ESPERA_VIDEO_MS);
      expect(video()).toBeNull();
      expect(within(region()).getAllByRole("img", { name: "Hongos" })[0]).toHaveAttribute("src", expect.stringContaining("a.webp"));
      avanzar(DURACION_IMAGEN_MS); // ahora dura lo mismo que una imagen
      expect(titulo()).toHaveTextContent("Locales");
    });

    it("el video falla (error de red o de formato) → póster", () => {
      render(<BannerPrincipal mensajes={MENSAJES} />);
      fireEvent.error(video()!);
      expect(video()).toBeNull();
      avanzar(DURACION_IMAGEN_MS);
      expect(titulo()).toHaveTextContent("Locales");
    });

    it("el navegador bloquea la reproducción automática → póster", async () => {
      play.mockRejectedValue(new DOMException("bloqueado", "NotAllowedError"));
      render(<BannerPrincipal mensajes={MENSAJES} />);
      await act(async () => {
        await Promise.resolve();
      });
      expect(video()).toBeNull();
    });

    it("el video se atasca esperando datos → póster", () => {
      render(<BannerPrincipal mensajes={MENSAJES} />);
      reproduce();
      fireEvent.waiting(video()!);
      avanzar(ESPERA_ATASCO_MS - 100);
      expect(video()).toBeInTheDocument();
      avanzar(100);
      expect(video()).toBeNull();
    });

    it("conexión lenta o ahorro de datos → nunca se descarga el video, solo su póster", () => {
      conexion({ effectiveType: "3g" });
      render(<BannerPrincipal mensajes={MENSAJES} />);
      expect(video()).toBeNull();
      expect(play).not.toHaveBeenCalled();
      avanzar(DURACION_IMAGEN_MS);
      expect(titulo()).toHaveTextContent("Locales");
    });

    it("esConexionLenta: 2g/3g, ahorro de datos y ancho de banda bajo; 4g o desconocida no", () => {
      expect(esConexionLenta({ effectiveType: "slow-2g" })).toBe(true);
      expect(esConexionLenta({ effectiveType: "2g" })).toBe(true);
      expect(esConexionLenta({ effectiveType: "3g" })).toBe(true);
      expect(esConexionLenta({ saveData: true, effectiveType: "4g" })).toBe(true);
      expect(esConexionLenta({ downlink: 0.8 })).toBe(true);
      expect(esConexionLenta({ effectiveType: "4g", downlink: 10 })).toBe(false);
      expect(esConexionLenta(undefined)).toBe(false);
    });

    it("con «reducir movimiento»: sin video, sin avance solo y sin «Pausar»", () => {
      movimientoReducido(true);
      render(<BannerPrincipal mensajes={MENSAJES} />);
      expect(video()).toBeNull();
      avanzar(DURACION_IMAGEN_MS * 4);
      expect(titulo()).toHaveTextContent("Frescura");
      expect(screen.queryByRole("button", { name: /Pausar el carrusel/ })).toBeNull();
    });
  });

  it("flechas, indicadores y teclado (← →)", () => {
    render(<BannerPrincipal mensajes={MENSAJES} />);
    fireEvent.click(screen.getByRole("button", { name: "Mensaje siguiente" }));
    expect(titulo()).toHaveTextContent("Locales");
    fireEvent.click(screen.getByRole("button", { name: "Mensaje anterior" }));
    fireEvent.click(screen.getByRole("button", { name: "Mensaje anterior" }));
    expect(titulo()).toHaveTextContent("Hogar");
    fireEvent.click(screen.getByRole("button", { name: "Mostrar mensaje 1 de 4" }));
    expect(titulo()).toHaveTextContent("Frescura");
    expect(screen.getByRole("button", { name: "Mostrar mensaje 1 de 4" })).toHaveAttribute("aria-current", "true");
    fireEvent.keyDown(region(), { key: "ArrowRight" });
    expect(titulo()).toHaveTextContent("Locales");
    fireEvent.keyDown(region(), { key: "ArrowLeft" });
    expect(titulo()).toHaveTextContent("Frescura");
  });

  it("muestra el crédito de cada medio con su enlace, rotulado como video o foto ilustrativa", () => {
    render(<BannerPrincipal mensajes={MENSAJES} />);
    const enlaces = within(region()).getAllByRole("link", { name: "Autor, Dominio público", hidden: true });
    expect(enlaces).toHaveLength(4);
    expect(enlaces[0]).toHaveAttribute("href", "https://commons.wikimedia.org/x");
    expect(region()).toHaveTextContent("Video ilustrativo");
    expect(region()).toHaveTextContent("Foto ilustrativa");
  });

  it("un medio sin licencia verificada muestra el aviso (sin enlace ni autor inventado) y aplica el encuadre por pantalla", () => {
    const pendiente: MensajeBanner[] = [
      { titulo: "Uno", texto: "u", medio: { tipo: "imagen", src: "/escenarios-preview/a.webp", alt: "Verduras", credito: { pendiente: "Imagen ilustrativa · autoría por confirmar" }, encuadre: { movil: "50% 62%", escritorio: "50% 55%" } } },
      { titulo: "Dos", texto: "d", medio: { tipo: "imagen", src: "/escenarios-preview/b.webp", alt: "Frutas", credito: { pendiente: "Imagen ilustrativa · autoría por confirmar" } } },
    ];
    render(<BannerPrincipal mensajes={pendiente} />);
    expect(region()).toHaveTextContent("Imagen ilustrativa · autoría por confirmar");
    expect(within(region()).queryAllByRole("link", { hidden: true })).toHaveLength(0);
    const foto = within(region()).getAllByRole("img", { name: "Verduras", hidden: true })[0]!;
    expect(foto.style.getPropertyValue("--pm")).toBe("50% 62%");
    expect(foto.style.getPropertyValue("--pd")).toBe("50% 55%");
    expect(foto.className).toContain("object-cover");
    expect(foto.className).toContain("[object-position:var(--pm)]");
    // La imagen nunca se deforma: se recorta (object-cover), no se estira.
    expect(foto.className).not.toMatch(/object-fill/);
  });

  it("el título activo es el único h2; el resto, texto sin nivel de encabezado", () => {
    render(<BannerPrincipal mensajes={MENSAJES} />);
    expect(within(region()).getAllByRole("heading", { level: 2 })).toHaveLength(1);
  });

  it("sin mensajes no muestra nada", () => {
    const { container } = render(<BannerPrincipal mensajes={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
