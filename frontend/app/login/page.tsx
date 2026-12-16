"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, Suspense, useState } from "react";
import { SelectorModo } from "@/components/auth/SelectorModo";
import { Boton, Campo, Enlace, Mensaje, Pagina } from "@/components/auth/ui";
import { type Modo, destinoTrasIngreso, leerModo } from "@/lib/acceso";
import { ErrorApi, obtenerPerfil } from "@/lib/api";
import { mensajeDeError, supabase } from "@/lib/supabase";

const AYUDA: Record<Modo, string> = {
  comprar: "Compre en varios puestos del mercado con un solo carrito.",
  vender: "Gestione los productos, precios e inventario de su puesto. El acceso lo habilita la administración del mercado.",
};

type Resultado = { tipo: "sin-puesto" } | { tipo: "cuenta-de-venta"; panel: string };

export default function Login() {
  return (
    <Suspense>
      <Ingreso />
    </Suspense>
  );
}

function Ingreso() {
  const router = useRouter();
  const parametros = useSearchParams();
  const [modo, setModo] = useState<Modo>(() => leerModo(parametros.get("modo")));
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);

  function cambiarModo(m: Modo) {
    setModo(m);
    setError(null);
    // La URL refleja la elección para que «Vender en el mercado» se pueda enlazar directamente.
    router.replace(m === "vender" ? "/login?modo=vender" : "/login", { scroll: false });
  }

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    setCargando(true);
    setError(null);
    try {
      const { error } = await supabase().auth.signInWithPassword({
        email: String(datos.get("email")).trim(),
        password: String(datos.get("contrasena")),
      });
      if (error) return setError(mensajeDeError(error));
      // El rol se lee SIEMPRE del backend (PostgreSQL); la elección de la pantalla no lo cambia.
      const perfil = await obtenerPerfil();
      const destino = destinoTrasIngreso(modo, perfil.rol, parametros.get("siguiente"));
      if (destino.tipo === "ir") return router.replace(destino.ruta);
      setResultado(destino);
    } catch (err) {
      if (err instanceof ErrorApi && (err.estado === 401 || err.estado === 403)) {
        await supabase().auth.signOut();
        setError(err.estado === 403 ? err.message : "Su sesión no es válida. Inicie sesión de nuevo.");
      } else {
        setError("No se pudo completar la operación. Inténtelo de nuevo.");
      }
    } finally {
      setCargando(false);
    }
  }

  if (resultado) return <ResultadoIngreso resultado={resultado} alSalir={() => setResultado(null)} />;

  return (
    <Pagina
      titulo="Iniciar sesión"
      pie={
        <>
          <p><Enlace href="/recuperar-contrasena">¿Olvidó su contraseña?</Enlace></p>
          {modo === "comprar" ? (
            <p>¿No tiene cuenta? <Enlace href="/registro">Regístrese</Enlace></p>
          ) : (
            <p>¿Aún no tiene un puesto habilitado? <Enlace href="/registro?modo=vender">Vea cómo vender en el mercado</Enlace></p>
          )}
        </>
      }
    >
      <SelectorModo modo={modo} alCambiar={cambiarModo} />
      <p className="-mt-2 mb-5 text-sm text-tinta-media" aria-live="polite">{AYUDA[modo]}</p>
      <form onSubmit={enviar} noValidate>
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <Campo etiqueta="Correo electrónico" name="email" type="email" autoComplete="email" required />
        <Campo etiqueta="Contraseña" name="contrasena" type="password" autoComplete="current-password" required />
        <Boton type="submit" cargando={cargando}>{modo === "vender" ? "Entrar a mi puesto" : "Entrar"}</Boton>
      </form>
    </Pagina>
  );
}

const claseSecundaria =
  "flex h-12 w-full items-center justify-center rounded-xl bg-crema-100 px-4 font-bold text-tinta transition-[transform,background-color] duration-150 hover:bg-crema-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 focus-visible:ring-offset-2";
const clasePrimaria =
  "flex h-12 w-full items-center justify-center rounded-xl bg-marca-600 px-4 font-bold text-white transition-[transform,background-color] duration-150 hover:bg-marca-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 focus-visible:ring-offset-2";

/** La sesión quedó iniciada, pero el rol no corresponde a lo elegido: se explica y se ofrecen los caminos válidos. */
function ResultadoIngreso({ resultado, alSalir }: { resultado: Resultado; alSalir: () => void }) {
  async function salir() {
    await supabase().auth.signOut();
    alSalir();
  }
  if (resultado.tipo === "sin-puesto") {
    return (
      <Pagina titulo="Su cuenta es de comprador">
        <Mensaje tipo="ok">
          Inició sesión, pero su cuenta no tiene un puesto habilitado. Para vender, la administración del mercado debe registrar su puesto y
          asignarle permisos de comerciante.
        </Mensaje>
        <div className="mt-2 grid gap-3">
          <Link href="/" className={clasePrimaria}>Seguir comprando</Link>
          <button type="button" onClick={salir} className={claseSecundaria}>Cerrar sesión</button>
        </div>
      </Pagina>
    );
  }
  return (
    <Pagina titulo="Su cuenta es de vendedor">
      <Mensaje tipo="ok">
        Puede recorrer el catálogo, pero el carrito es solo para cuentas de comprador. Su trabajo diario está en su panel.
      </Mensaje>
      <div className="mt-2 grid gap-3">
        <Link href={resultado.panel} className={clasePrimaria}>Ir a mi panel</Link>
        <Link href="/catalogo" className={claseSecundaria}>Ver el catálogo</Link>
      </div>
    </Pagina>
  );
}
