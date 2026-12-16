# Inventario de fotografías del MVP · 2026-11-29

> **Estado:** inventario de candidatas con licencia **verificada por la API de metadatos de Wikimedia Commons**
> (`extmetadata.LicenseShortName`, `Artist`, `Restrictions`) el 2026-11-29. **Ninguna se ha descargado ni incorporado.**
> Requieren revisión visual y aprobación del responsable (D1) antes de usarse. Reglas: spec 007, CA-UI-13 y decisión D1
> (CC0, dominio público, CC BY sin «SA», propias o expresamente autorizadas; nunca Unsplash ni licencias inciertas).

## 1. Qué se necesita

| Recurso | Cantidad | Uso | Especificación |
|---|---|---|---|
| Fotos de producto de **demostración** | 20 (una por producto del seed) | Solo `mercado_dev` (local); rotuladas «Foto ilustrativa» | WebP ≤ 2 MB, 1200 × 900 (4:3) o 1200 × 1200, sRGB; producto centrado; preferible fondo transparente o claro uniforme. Archivo `frontend/public/demo/productos/<slug>.webp` y entrada en `procedencia.json` (licencia, autor, `paginaOrigen`, `ilustrativa: true`, `sha256`) |
| Fotos de producto **reales** | Las que suba cada comerciante | Producción | Propias o autorizadas (el panel exige confirmarlo); el navegador las optimiza a WebP ≤ 1600 px sin metadatos; el servidor valida tipo real y ≤ 2 MB |
| Fotos editoriales (carrusel, acceso) | 2 en uso + 1 opcional | Inicio y acceso | Ya incorporadas: `banner-papas.webp` y `hero-zanahorias.webp` (CC BY 4.0, `frontend/public/editorial/procedencia.json`). Falta una tercera para la diapositiva de categorías y una de mayor resolución vertical para la pantalla de acceso (la actual mide 1920 × 540) |
| Fotos de categoría | 8 (opcional) | Fichas de categoría | Hoy se usan iconos; solo si se aprueban fotos CC0 / CC BY coherentes entre sí |

## 2. Recortes con transparencia

No se encontró ningún PNG con transparencia real, de buena calidad y licencia admitida, para estos productos. Las
candidatas con **fondo blanco uniforme** (Evan-Amos, Paolo Neo) permiten un recorte limpio. Recortar es una obra derivada:
se admite en CC0 y dominio público; en CC BY hay que indicar «recortada» en `cambios` y conservar el crédito. Revisar halos
y bordes antes de aprobar.

## 3. Candidatas pertinentes (licencia verificada)

| Producto | Archivo en Wikimedia Commons | Licencia (API) | Autor | Tamaño | Observación |
|---|---|---|---|---|---|
| Palta fuerte | [Persea americana from Canadian supermarket.jpg](https://commons.wikimedia.org/wiki/File:Persea_americana_from_Canadian_supermarket.jpg) | CC0 | Wilfredor | 7712x5141 | Palta entera; fondo a revisar |
| Plátano de seda | [Banana Fruit.JPG](https://commons.wikimedia.org/wiki/File:Banana_Fruit.JPG) | Public domain | ZooFari | 2413x1768 | Fondo claro, apto para recorte |
| Plátano de seda | [Bunch of bananas on sale.jpg](https://commons.wikimedia.org/wiki/File:Bunch_of_bananas_on_sale.jpg) | CC0 | Wilfredor | 4165x2767 | Racimo en venta |
| Limón sutil | [Citrus aurantifolia.jpg](https://commons.wikimedia.org/wiki/File:Citrus_aurantifolia.jpg) | CC BY 4.0 | AlexandreAssatiani | 3024x4032 | Especie correcta (lima ácida) |
| Mandarina | [Mandarin fruit on white background.jpg](https://commons.wikimedia.org/wiki/File:Mandarin_fruit_on_white_background.jpg) | Public domain | Paolo Neo | 2048x1536 | Fondo blanco, apto para recorte |
| Tomate italiano | [Solanum lycopersicum 'Roma' (tomato), fruit (SaatPilot).jpg](https://commons.wikimedia.org/wiki/File:Solanum_lycopersicum_%27Roma%27_(tomato),_fruit_(SaatPilot).jpg) | CC BY 4.0 | Steffen Bauer (www.saatpilot.de) | 1086x1448 | Variedad Roma |
| Tomate italiano | [Midnight Roma tomatoes - Arlington, MA.jpg](https://commons.wikimedia.org/wiki/File:Midnight_Roma_tomatoes_-_Arlington,_MA.jpg) | CC0 | Daderot | 4032x2268 | Variedad Roma, en mercado |
| Cebolla roja | [CSA-Red-Spring-Onions.jpg](https://commons.wikimedia.org/wiki/File:CSA-Red-Spring-Onions.jpg) | Public domain | Evan-Amos | 5550x3690 | Cebolla china roja, no cebolla roja de bulbo: parcial |
| Camote amarillo | [Sweet Potatos.jpg](https://commons.wikimedia.org/wiki/File:Sweet_Potatos.jpg) | CC0 | စာကလေး SarKaLay | 4000x2992 | Camote entero |
| Lenteja bebé | [Lens culinaris seeds.jpg](https://commons.wikimedia.org/wiki/File:Lens_culinaris_seeds.jpg) | Public domain | Rainer Zenz at German Wikipedia | 1107x1367 | Lenteja (no «bebé»): ilustrativa |
| Lenteja bebé | [Red lentils (1).jpg](https://commons.wikimedia.org/wiki/File:Red_lentils_(1).jpg) | CC0 | Fumikas Sagisavas | 3000x3000 | Lenteja roja: solo ilustrativa |
| Arroz extra | [Raw White Rice.jpg](https://commons.wikimedia.org/wiki/File:Raw_White_Rice.jpg) | CC0 | Uthman salma | 3024x4032 | Arroz blanco crudo |
| Huevos rosados | [White-&-Brown-Eggs.jpg](https://commons.wikimedia.org/wiki/File:White-%26-Brown-Eggs.jpg) | Public domain | Evan-Amos | 3580x1760 | Fondo blanco (Evan-Amos) |
| Huevos rosados | [6-Pack-Chicken-Eggs.jpg](https://commons.wikimedia.org/wiki/File:6-Pack-Chicken-Eggs.jpg) | Public domain | Evan-Amos | 4212x2560 | Fondo blanco (Evan-Amos) |
| Pechuga de pollo | [Raw chicken slices.jpg](https://commons.wikimedia.org/wiki/File:Raw_chicken_slices.jpg) | CC0 | kakyusei | 3888x2592 | Pollo crudo en filetes |
| Bonito fresco | [Euthynnus alletteratus USA.jpg](https://commons.wikimedia.org/wiki/File:Euthynnus_alletteratus_USA.jpg) | CC BY 4.0 | robbieedun | 2048x1672 | Otra especie (bacoreta), no el bonito peruano: solo ilustrativa |

**Sin candidata adecuada** (la búsqueda solo devolvió imágenes no pertinentes o con licencia no admitida): Mango Kent,
Culantro, Papa amarilla (solo platos cocinados), Frejol canario, Aceite vegetal, Queso fresco, Carne de res para guiso y
Choros frescos. Opciones: fotos **propias** del mercado (con autorización escrita del puesto si aparece su mercadería) o
una búsqueda manual adicional en Commons u otros repositorios CC0.

**Descartadas por licencia o pertinencia** (ejemplos): resultados CC BY-SA (cebolla, mango y palta de otros autores),
ilustraciones, platos cocinados, grabados históricos y fotos con personas identificables.

## 4. Cómo se incorpora una foto aprobada (demostración)

1. Descargar el original desde su página de Commons y guardar su SHA-256 (procedencia).
2. Recortar o encuadrar, convertir a WebP (≤ 2 MB) y calcular el SHA-256 del WebP final.
3. Añadir la entrada a `frontend/public/demo/productos/procedencia.json` (`archivo`, `licencia`, `autor`, `paginaOrigen`,
   `ilustrativa: true`, `cambios`, `sha256`).
4. `npm run db:dev:fotos` en `backend/`: solo asocia las fotos con procedencia válida (`motivoSinProcedencia`); las demás
   quedan como «pendientes» con el motivo. La interfaz las rotula «Foto ilustrativa».
5. Las fotos de demostración no se versionan ni se despliegan (`frontend/.gitignore`).
