"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, Suspense, useState } from "react";
import { SelectorModo } from "@/components/auth/SelectorModo";
import { Boton, Campo, Enlace, Mensaje, Pagina } from "@/components/auth/ui";
import { type Modo, leerModo } from "@/lib/acceso";
import { ErrorApi, registrarCliente } from "@/lib/api";

export default function Registro() {
  return (
    <Suspense>
      <Alta />
    </Suspense>
  );
}

/** Pasos reales para vender: no hay autorregistro comercial (los permisos los concede la administración en el backend). */
const PASOS_VENDER = [
  "Cree una cuenta con su correo; empieza como cuenta de comprador.",
  "Pida en la administración del mercado el alta de su puesto con el correo de su cuenta.",
  "La administración registra su comercio y su puesto y le asigna permisos de comerciante.",
  "Entre con «Quiero vender» para publicar productos, precios, fotografías e inventario.",
];

function Alta() {
  const router = useRouter();
  const parametros = useSearchParams();
  const [modo, setModo] = useState<Modo>(() => leerModo(parametros.get("modo")));
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);
  const [cargando, setCargando] = useState(false);

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const contrasena = String(d.get("contrasena"));
    if (contrasena.length < 8) return setError("La contraseña debe tener al menos 8 caracteres.");
    if (contrasena !== String(d.get("confirmar"))) return setError("Las contraseñas no coinciden.");
    setCargando(true);
    setError(null);
    try {
      await registrarCliente({
        email: String(d.get("email")).trim(),
        contrasena,
        nombres: String(d.get("nombres")).trim(),
        apellidos: String(d.get("apellidos")).trim(),
        telefono: String(d.get("telefono")).trim() || undefined,
      });
      setListo(true);
    } catch (err) {
      setError(err instanceof ErrorApi ? err.message : "No se pudo completar el registro.");
    } finally {
      setCargando(false);
    }
  }

  if (listo) {
    return (
      <Pagina titulo="Revise su correo" pie={<Enlace href="/login">Ir a iniciar sesión</Enlace>}>
        <Mensaje tipo="ok">
          Le enviamos un enlace para confirmar su correo electrónico. Cuando lo confirme podrá iniciar sesión.
        </Mensaje>
      </Pagina>
    );
  }

  function cambiarModo(m: Modo) {
    setModo(m);
    router.replace(m === "vender" ? "/registro?modo=vender" : "/registro", { scroll: false });
  }

  if (modo === "vender") {
    return (
      <Pagina titulo="Vender en el mercado" pie={<p>¿Ya tiene su puesto habilitado? <Enlace href="/login?modo=vender">Entre a su puesto</Enlace></p>}>
        <SelectorModo modo={modo} alCambiar={cambiarModo} />
        <p className="mb-4 text-sm text-tinta-media">Los puestos los habilita la administración del mercado, para que solo los comerciantes reales vendan.</p>
        <ol className="mb-6 space-y-3 text-sm text-tinta">
          {PASOS_VENDER.map((paso, i) => (
            <li key={paso} className="flex gap-3">
              <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-tinta text-xs font-bold text-white">{i + 1}</span>
              <span className="pt-0.5">{paso}</span>
            </li>
          ))}
        </ol>
        <Link
          href="/registro"
          onClick={(e) => { e.preventDefault(); cambiarModo("comprar"); }}
          className="flex h-12 w-full items-center justify-center rounded-xl bg-marca-600 px-4 font-bold text-white transition-[transform,background-color] duration-150 hover:bg-marca-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-600 focus-visible:ring-offset-2"
        >
          Crear mi cuenta
        </Link>
      </Pagina>
    );
  }

  return (
    <Pagina titulo="Crear cuenta" pie={<p>¿Ya tiene cuenta? <Enlace href="/login">Inicie sesión</Enlace></p>}>
      <SelectorModo modo={modo} alCambiar={cambiarModo} />
      <form onSubmit={enviar} noValidate>
        {error && <Mensaje tipo="error">{error}</Mensaje>}
        <Campo etiqueta="Nombres" name="nombres" autoComplete="given-name" required maxLength={100} />
        <Campo etiqueta="Apellidos" name="apellidos" autoComplete="family-name" required maxLength={100} />
        <Campo etiqueta="Teléfono (opcional)" name="telefono" type="tel" autoComplete="tel" />
        <Campo etiqueta="Correo electrónico" name="email" type="email" autoComplete="email" required />
        <Campo etiqueta="Contraseña (mínimo 8 caracteres)" name="contrasena" type="password" autoComplete="new-password" required minLength={8} maxLength={72} />
        <Campo etiqueta="Confirmar contraseña" name="confirmar" type="password" autoComplete="new-password" required />
        <Boton type="submit" cargando={cargando}>Registrarme</Boton>
      </form>
    </Pagina>
  );
}
