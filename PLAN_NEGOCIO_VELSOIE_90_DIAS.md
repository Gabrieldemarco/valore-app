# Velsoie — Plan de negocio y lanzamiento de 90 días

**Actualizado:** 9 de diciembre de 2026 (auditoría base del 7 de diciembre; verificación de producto y despliegues del 8–9 de diciembre)
**Horizonte:** 9 de diciembre de 2026 al 9 de marzo de 2027
**Empresa operadora:** Nexorux LLC, Wyoming, EE. UU. (dato informado por el propietario)
**Cobros internacionales:** Stripe conectado a Mercury (dato informado por el propietario)
**Lanzamiento comercial:** mundial desde el inicio; Stripe en USD para cobros internacionales y métodos locales por país cuando estén habilitados
**Mercado piloto:** cuidado personal en español, portugués e inglés; Uruguay como primer caso local
**Estado:** aplicación desplegada en VPS y GitHub sincronizado. El lanzamiento comercial todavía no empezó; las cuentas existentes son demos/pruebas.

> Este documento diferencia datos observados de objetivos y supuestos. Las metas no son una garantía de resultados.

## Contenido

1. [Resumen ejecutivo](#1-resumen-ejecutivo)
2. [Auditoría de preparación](#2-auditoría-de-preparación)
3. [Cliente objetivo y propuesta de valor](#3-cliente-objetivo-y-propuesta-de-valor)
4. [Mercado y competencia](#4-mercado-y-competencia)
5. [Modelo de negocio y precios](#5-modelo-de-negocio-y-precios)
6. [Plan de ventas](#6-plan-de-ventas)
7. [Marketing](#7-marketing)
8. [Calendario de 90 días](#8-calendario-de-90-días)
9. [Métricas semanales](#9-métricas-semanales)
10. [Operación, seguridad y cumplimiento](#10-operación-seguridad-y-cumplimiento)
11. [Riesgos](#11-riesgos)
12. [Primeras diez acciones](#12-primeras-diez-acciones)
13. [Criterio de éxito al día 90](#13-criterio-de-éxito-al-día-90)

## 1. Resumen ejecutivo

Velsoie es una plataforma web para que negocios de cuidado personal publiquen su agenda, reciban reservas online y administren profesionales, clientes, servicios y operación diaria. El producto ya funciona en producción. Incluye una página de reservas con marca del negocio, gestión de equipo, historial de clientes, caja/POS, reportes, promociones y reseñas.

La oportunidad es venderla como **la agenda que trabaja mientras el profesional atiende**. El mercado inicial incluye barberías, peluquerías, uñas, pestañas/cejas, depilación y estética, masajes y spa. El sistema puede servirles con un flujo similar, pero cada segmento necesita una página, un anuncio, una demo y ejemplos propios. No mezclar todos los rubros en un solo mensaje ni entrar de inmediato en clínicas con requisitos diferentes.

La aplicación está desplegada y operativa, pero aún no se lanzó al mercado. Las 9 cuentas detectadas son demos y pruebas internas; no deben contarse como clientes, bajas ni tracción. Por el mismo motivo, los estados de suscripción, las facturas Stripe, las reservas y la ausencia de reseñas de esas cuentas no sirven como línea base comercial. Antes del lanzamiento hay que separar o etiquetar los datos demo y empezar a medir prospectos, negocios reales, activación, pagos, reservas y retención desde cero. Velsoie tiene dos públicos: el establecimiento que paga y la persona que reserva.

**Meta de crecimiento al día 90 (9 de marzo de 2027):** 100 locales pagos activos y 2.000 reservas online mensuales realizadas por sus clientes finales (20 por local como promedio), partiendo de cero clientes reales confirmados. **Piso operativo:** 50 locales/1.000 reservas mensuales; **meta objetivo:** 100/2.000; **stretch:** 150/3.000. Son metas de planificación, no un pronóstico: requieren adquisición digital, alianzas y capacidad de ventas, onboarding y soporte. Si el equipo o presupuesto no alcanzan, usar el piso de 50.

### Actualización de producto verificada al 9 de diciembre

- **Lanzamiento mundial:** el registro y la web pueden estar abiertos globalmente desde el primer día. La captación paga debe medirse por país y rubro; disponibilidad global no significa que precios, impuestos, soporte y métodos locales ya estén habilitados en todos los países.
- **Correo general de la plataforma:** `/admin` permite configurar Hostinger, Titan, Gmail u otro SMTP. Para Titan, el preset usa `smtp.titan.email` y permite cambiar el servidor para cuentas de otra región. La contraseña se guarda cifrada; el remitente se usa para correos de la plataforma y como respaldo de notificaciones. El correo de prueba se envía a `pedroprepelec@gmail.com`.
- **Correo de profesionales:** existe configuración de remitente por profesional, separada del remitente general. Antes de prometer compatibilidad con cualquier proveedor, validar el servidor SMTP y la autenticación usados por cada cuenta.
- **Reseñas:** cada establecimiento puede habilitarlas o deshabilitarlas; su panel permite revisar, aprobar y responder reseñas. La API del cliente lista sus reseñas y turnos completados elegibles de distintos negocios; no encontré una pantalla del cliente conectada a esa API, así que confirmar/agregar esa vista antes de anunciar el historial global como disponible.
- **Producción:** el código de correo se publicó en el VPS y GitHub; el endpoint de salud respondió correctamente con PostgreSQL y Redis conectados. Esto no sustituye una prueba periódica de envío, reservas y pagos reales.

## 2. Auditoría de preparación

### Producción comprobada

| Área | Hallazgo | Estado |
|---|---|---|
| Sitio y API | El endpoint público de salud respondió status ok, entorno production, PostgreSQL conectado y Redis conectado. El mismo endpoint reporta Sentry desactivado. | Verde para operación básica |
| VPS | 52 días de uptime; Node 20.20.2; disco raíz 33% usado; memoria disponible aproximada 2,5 GiB. | Adecuado para un piloto |
| Servicios | Nginx, PostgreSQL y Redis activos; la configuración de Nginx pasó su validación; PM2 muestra el backend online. | Verde con endurecimiento pendiente |
| Backups | Se encontraron respaldos diarios; el más reciente era del 7 de diciembre de 2026 a las 03:00. No se restauró ninguno en esta auditoría. | Hay backup; falta probar recuperación |
| Pagos | El propietario informa que Nexorux LLC (Wyoming) tiene Stripe conectado a Mercury. La API pública entrega precios en UYU para Mercado Pago y USD para Stripe. Los registros actuales pertenecen a pruebas/demo. | La infraestructura de cobro está informada como conectada; validar compra real y conciliación antes de vender |
| Docs y métricas | Las rutas públicas de documentación y métricas respondieron 401 sin autenticación. | Buen control observado |
| Cuentas | 9 establecimientos de demo/prueba; no son clientes de mercado. | Excluirlos de adquisición, churn y MRR |
| Actividad | Los datos de reservas y reseñas consultados pertenecen a las demos. | No constituyen una línea base de uso del mercado |
| Cobros | Las facturas y estados detectados pertenecen a las pruebas; no se atribuyen como ingresos comerciales confirmados. | Conciliar pagos reales desde el primer cliente |
| Seguridad operativa | PM2 corre como root y acumula 78 reinicios. Estaba online; el número de reinicios no prueba una falla, pero hay que investigar la causa. | Amarillo |
| Observabilidad | Sentry está desactivado según el endpoint de salud. | Amarillo |
| Email de plataforma | `/admin` ya ofrece SMTP para Hostinger, Titan, Gmail y servidor personalizado; la clave queda cifrada. El test se dirige a `pedroprepelec@gmail.com`. | Configuración ya disponible; mantener comprobación de entrega y reputación |
| Email de profesionales | Se guarda una cuenta de remitente independiente por profesional. | Probar recepción real por proveedor antes de recomendar una configuración |
| WhatsApp | Twilio se puede configurar en el panel; la disponibilidad de las variables no confirma conexión ni entrega. | No prometer recordatorios por WhatsApp hasta validar envío real |

### Producto y promesa comercial

**Funciones observadas:** reservas públicas, agenda por profesional, servicios, ficha e historial de clientes, página del negocio, caja/POS, estadísticas, promociones, productos y reseñas. Las reseñas de las cuentas actuales pertenecen a datos demo y no son una línea base comercial.

**Inconsistencias a corregir antes de pautar:**

1. La política es 15 días estándar y 30 con un cupón enviado por Velsoie. El alta acepta el código de campaña configurado en `TRIAL_PROMO_CODE`; el servidor lo valida y guarda el código usado en el establecimiento. Producción tiene activo `VELSOIE30`, sin límite de usos ni vencimiento automático: cambiarlo o quitarlo al cerrar la campaña. Confirmar el flujo al incorporar el primer piloto real. Los cupones existentes dentro de las reservas son descuentos distintos para servicios.
2. La página de precios muestra USD por defecto. Para visitas de Uruguay conviene mostrar UYU primero y permitir cambiar a USD; para otros países, mostrar el precio y moneda habilitados para ese mercado. Las etiquetas actuales usan el símbolo $ en ambas monedas; usar UYU 400 o $U 400 y USD 10.
3. La página de precios se alineó con las funciones habilitadas por plan; verificar recordatorios, sincronización y páginas con una cuenta real antes de invertir en publicidad.
4. Hay POS y reportes, pero en el código revisado no encontré integración de CFE/eFactura con DGI. No vender el POS como facturación electrónica. DGI informa que desde el 1/1/2025 los contribuyentes de IVA —incluido IVA Mínimo, con excepciones puntuales— deben emitir comprobantes electrónicos. Verificarlo con asesor contable y evaluar alianza con proveedor de CFE.
5. Probar el recorrido de alta, publicación de agenda, reserva, recordatorio y pago de suscripción. La presencia de credenciales no prueba que el proceso completo funcione.

### Decisión

**Lanzar Velsoie mundialmente desde el inicio**, con alta global y cobro internacional en USD mediante Stripe conectado a Mercury según lo informado por el propietario. En paralelo, enfocar campañas y soporte por país y vertical; sumar métodos locales después de validar cobro, impuestos y operación. La prueba estándar es de 15 días y la promoción de 30 días usa un cupón enviado por Velsoie. Antes de ampliar inversión, probar reservas, recordatorios y compra real, y conciliar Stripe/Mercury/Velsoie. No contar demos como clientes ni como ingresos.

## 3. Cliente objetivo y propuesta de valor

### Segmentos iniciales

1. Barberías y peluquerías: agenda por profesional, servicios de distintas duraciones, reservas por Instagram/WhatsApp.
2. Uñas, pestañas, cejas y depilación: profesionales independientes y estudios con citas largas y repetición periódica.
3. Estética, masajes y spa: múltiples servicios, cabinas, tiempos de preparación y coordinación de staff.
4. Tatuajes y otros servicios de cuidado personal: probar después de validar el alta y las reglas de reserva de los tres segmentos anteriores.

**Comprador:** dueño o administrador del local.
**Usuarios diarios:** dueño, recepcionista y profesionales.
**Problema:** el teléfono interrumpe la atención; las reservas llegan por varios canales; los cambios generan confusión; los mensajes fuera de horario quedan sin respuesta.

**Cliente final:** persona que elige negocio, servicio, profesional y horario en el link del establecimiento. En esta fase, adquirirla principalmente a través de los links/QR de los locales; no comprar publicidad masiva a consumidores hasta que exista suficiente oferta y una experiencia de descubrimiento con cobertura por ciudad.

### Promesa

> **Velsoie mantiene tu agenda abierta mientras atendés: tus clientes reservan desde un link y vos organizás profesionales, servicios, clientes y caja en un solo lugar.**

No prometer todavía “más ingresos” ni un porcentaje de reducción de ausencias. Medir resultados en los pilotos primero.

**Posicionamiento:** Velsoie — reservas, agenda y gestión para negocios de cuidado personal.
**Diferenciadores a probar:** configuración guiada en español, precios locales, página del negocio, equipo multi-profesional y operación centralizada.

## 4. Mercado y competencia

Los precios públicos consultados sirven como referencia, no como comparación completa:

| Alternativa | Precio público consultado | Implicación |
|---|---:|---|
| Bookza Uruguay | Gratis; Básico USD 4/mes; Pro USD 10/mes; Ultra USD 39/mes. | Existe presión de plan gratis y de precio bajo. Velsoie debe vender asistencia y gestión integral. |
| Silla Libre | UYU 800/mes o USD 19/mes en Uruguay. | Referencia local; el Estándar de Velsoie, UYU 760, debe explicar claramente su valor adicional. |
| Fresha | USD 19,95/mes independiente o USD 14,95 por integrante/mes para equipos; comisión única de 20%, mínimo USD 6, por cliente nuevo atribuido al marketplace. | El precio por asiento y la comisión de marketplace importan al comparar. |

Fuentes: [Bookza Uruguay](https://bookza.ai/uy/barberias), [Silla Libre](https://www.sillalibre.com/), [Fresha precios](https://www.fresha.com/es/pricing).

### Disponibilidad mundial, en etapas

- **Sitio y adquisición:** abrir la web, la lista de espera y las demostraciones a personas de cualquier país desde el inicio. La aplicación ya incluye español, inglés y portugués; priorizar la atención comercial en esos idiomas y traducir los términos, onboarding y soporte antes de invertir en un mercado nuevo.
- **Cobro internacional:** el propietario informa que Nexorux LLC está registrada en Wyoming y que Stripe está conectado a su cuenta de Mercury. EE. UU. figura como país admitido por Stripe, por lo que Stripe en USD es la ruta principal para vender a clientes internacionales, sujeto a las restricciones de Stripe, las tarjetas y las transacciones permitidas.
- **Mercury y facturas:** Mercury ofrece herramientas para crear y enviar facturas con enlace de pago, elegir moneda y añadir impuestos; la conexión Stripe puede habilitar pagos con tarjeta en esos enlaces. Mercury es también la cuenta receptora de fondos según lo informado. No encontré una integración de Mercury dentro de Velsoie: separar facturas manuales de Mercury de las suscripciones que cobra la app para evitar doble cobro o contar dos veces los ingresos. Confirmar qué flujo se usa para cada cliente y conciliar Stripe, Mercury y Velsoie.
- **Cobro local en América Latina:** Mercado Pago está configurado para UYU. Aunque Mercado Pago opera en Argentina, Brasil, México, Colombia, Chile, Perú, Uruguay y Ecuador, cada cuenta/integración requiere revisar credenciales, medios y reglas; su documentación de Cross Border describe un flujo separado sujeto a elegibilidad. No reutilizar una credencial uruguaya como si habilitara automáticamente todos esos países. Fuentes: [Mercado Libre — presencia de Mercado Pago](https://www.sec.gov/Archives/edgar/data/1099590/000109959026000023/meli-20260630.htm), [Mercado Pago — Cross Border](https://www.mercadopago.com.ar/developers/es/docs/cross-border-payments/cross-border-payments-checkout-api-orders).
- **Monedas:** hoy los precios de la aplicación están preparados en UYU para Mercado Pago y USD para Stripe. Stripe admite más monedas de presentación, pero el código actual no entrega precios locales para el mundo. Mostrar USD al comienzo fuera de Uruguay, comunicar que el banco puede convertir la compra y habilitar nuevas monedas solo después de probar precios, cobros, reembolsos e impuestos.
- **Orden de expansión:** Uruguay como mercado piloto; después, 1–2 países hispanohablantes donde se confirme cobro, soporte y obligación fiscal; luego Brasil con interfaz/soporte en portugués; después mercados en inglés. Mantener el alta global abierta, pero mostrar el método de pago que realmente se pueda usar según país.
- **Mercado objetivo de los primeros 90 días:** no intentar vender activamente a todos los países a la vez. Operar Uruguay y un pequeño grupo de países confirmados en paralelo; mantener el sitio accesible mundialmente y registrar país, idioma, moneda y bloqueo de pago de cada oportunidad para elegir el siguiente mercado con datos.

Nexorux LLC y la conexión Stripe/Mercury dan una base para captar clientes globales desde EE. UU. Stripe documenta más de 135 monedas de presentación, pero Velsoie hoy publica UYU y USD: iniciar cobro internacional en USD y desarrollar moneda local por mercado después de probar precios, cobros, reembolsos e impuestos. Stripe advierte que el banco del cliente puede cobrar conversión si la moneda de cobro difiere de la de su tarjeta. Fuentes: [Stripe — países admitidos](https://stripe.com/global), [Stripe — monedas y conversión](https://docs.stripe.com/currencies), [Mercury — crear y enviar facturas](https://support.mercury.com/hc/en-us/articles/29647863093908-Creating-and-sending-an-invoice).

No asigno un tamaño de mercado sectorial con una cifra inventada. Para el lanzamiento, crear una base verificable de 3.000 negocios en varios países e idiomas, etiquetados por rubro, país, tamaño y canal de reserva; priorizar los segmentos que activen y paguen, no los que solo respondan.

## 5. Modelo de negocio y precios

El ingreso principal es una suscripción mensual por establecimiento, con límites y funciones por tamaño. Ingresos futuros posibles: migración de agenda, capacitación o paquetes de mensajería, si el costo de soporte y la demanda lo justifican. El modelo observado es suscripción; no asumir comisión por cada reserva.

| Plan | Precio regular | Oferta primeros 3 meses | Cliente |
|---|---:|---:|---|
| Básico | UYU 400/mes | UYU 280/mes | Profesional independiente |
| Estándar | UYU 760/mes | UYU 560/mes | Equipo de hasta 3; plan recomendado |
| Premium | UYU 1.160/mes | UYU 840/mes | Local con equipo mayor y funciones avanzadas |

La API también ofrece USD 10/19/29 y promociones USD 7/14/21. Mantener la prueba estándar de 15 días. La campaña activa ofrece 30 días con `VELSOIE30`; el código se comparte directamente con prospectos y sigue habilitado hasta que el equipo lo rote o desactive. En Uruguay mostrar UYU; fuera del país usar USD hasta tener moneda local probada. Explicar qué ocurre al terminar: plan gratuito, pago o suspensión.

### Oferta de lanzamiento

- Prueba de 15 días.
- Configuración inicial sin costo para los primeros 10 locales: logo, servicios, profesionales, horario y link/QR.
- Precio promocional actual para los primeros tres ciclos; comunicar el precio regular posterior.
- Sin permanencia anual durante el piloto.
- Un mes de crédito por cada negocio referido que termine su prueba y pague.

No agregar descuentos hasta identificar la objeción real de cada prospecto.

### Costos y punto de equilibrio

Registrar cada mes VPS, dominio, correo, mensajería, comisiones de pago, soporte, publicidad, impuestos/contabilidad y horas de onboarding. Calcular margen como cobros netos menos comisiones, costos variables y costos fijos. Punto de equilibrio: costos fijos mensuales divididos por contribución neta promedio por local. No tratar facturas emitidas como ingreso cobrado.

### Escenarios de MRR al día 90

Son sensibilidades ilustrativas, no un pronóstico de utilidad. Se usa la mezcla de planes del embudo: 60% Básico, 30% Estándar y 10% Premium. No se descuentan bajas, impagos, comisiones, impuestos ni costos.

| Locales pagos | MRR en promoción: ARPA USD 10,50 | MRR regular: ARPA USD 14,60 |
|---:|---:|---:|
| 50 | USD 525/mes | USD 730/mes |
| 100 | USD 1.050/mes | USD 1.460/mes |
| 150 | USD 1.575/mes | USD 2.190/mes |

Para operación uruguaya se puede consultar el equivalente en UYU de la tabla pública actual; no convertir con una tasa fija ni sumar moneda local a estos importes sin conciliar el precio aplicado por cada cuenta.

## 6. Plan de ventas

### Proceso

1. Armar una lista inicial de 3.000 negocios de cuidado personal, en países donde Stripe acepte cobros y Mercado Pago cuando haya configuración local. Etiquetar barberías, peluquerías, uñas, pestañas/cejas, depilación, estética y masajes/spa.
2. Contactar de forma personalizada por Instagram o WhatsApp comercial; mencionar algo concreto del local.
3. Calificar: cantidad de profesionales, turnos por día, canal actual, dolor principal, quién decide y cuándo podría probar.
4. Hacer demo de 10 minutos desde el celular del dueño.
5. Iniciar prueba guiada: cargar un servicio, un profesional, horario y compartir link/QR el mismo día.
6. Seguimiento en días 1, 3, 7 y 12; revisar primera reserva, dudas y precio posterior a la prueba.
7. Cerrar con pago y fijar revisión de valor a los 30 días.
8. Pedir recomendación solo después de que el negocio use el sistema.

### Primer mensaje

> Hola, [nombre]. Vi [observación concreta del negocio]. Estoy lanzando Velsoie, una agenda para negocios de cuidado personal: tus clientes eligen servicio, profesional y horario desde un link, y el turno entra mientras vos estás atendiendo. ¿Hoy coordinás las citas por WhatsApp o Instagram? Si te sirve, te muestro en 10 minutos cómo quedaría para [nombre del local]. La prueba estándar es de 15 días y te ayudo a configurarlo.

Si no responde, hacer un único seguimiento a los 3–4 días y luego detener el contacto.

### Demo y cierre

- Preguntar cómo coordinan turnos y qué se les complica.
- Reservar un servicio real de ese rubro desde el celular y mostrar la agenda del profesional.
- Mostrar link/QR, ficha de cliente y solo las funciones relacionadas con el dolor del dueño.
- Preguntar “¿Qué te impediría usarlo esta semana?”
- Cargar un servicio real durante la llamada. No terminar con “cualquier cosa me avisás”.

### Embudo para la meta de 100 locales pagos

El objetivo no depende de un solo canal. Medir por cohorte semanal y duplicar inversión solo donde la conversión a pago y retención funcionen.

| Canal | Actividad 90 días | Conversión asumida | Pagos que aporta |
|---|---:|---|---:|
| Captación digital/product-led | 8.000 visitas calificadas de páginas por rubro/idioma | 10% crea cuenta = 800; 60% publica agenda = 480; 15% de activados paga | 72 |
| Venta saliente | 2.000 contactos personalizados | 15% responde = 300; 50% llega a demo = 150; 20% de demos cierra | 30 |
| Alianzas/referidos | 20 socios activos entre distribuidores, academias, influencers de rubro y consultores | 2 referidos calificados por socio; 50% activa y paga | 20 |
| **Potencial del embudo** |  |  | **122** |

Las conversiones son supuestos a validar, no datos históricos de Velsoie. Atribuir cada alta a un canal principal y deduplicar contactos que lleguen por más de uno. Con conversión 20% menor, el resultado aproximado sería 98 pagos. Si no se pueden generar 8.000 visitas calificadas, 2.000 contactos y 20 socios, usar 50 como meta y no fingir que 100 se logra solo con publicaciones orgánicas.

### Tres niveles de meta al día 90

| Nivel | Locales pagos activos al 9 de marzo | Altas netas frente a 0 clientes reales iniciales | Ingreso mensual ilustrativo a precio promo* | A precio regular* |
|---|---:|---:|---:|---:|
| Piso | 50 | 50 | USD 525 | USD 730 |
| Objetivo | 100 | 100 | USD 1.050 | USD 1.460 |
| Stretch | 150 | 150 | USD 1.575 | USD 2.190 |

* Supone mezcla 60% Básico, 30% Estándar y 10% Premium: ARPA promocional medio USD 10,50 y regular USD 14,60. MRR ilustrativo, antes de comisiones, impuestos, bajas y costos. La prueba de 30 días con cupón y el descuento de precio por tres ciclos no deben combinarse hasta fijar la regla comercial.

Registrar cada etapa por país y vertical. Si el costo de adquisición excede tres meses de margen bruto, parar el canal y corregir segmentación, mensaje, activación o precio antes de subir el presupuesto.

## 7. Marketing

### Mensajes

- “Tu agenda toma turnos mientras atendés.”
- “Compartí un link; el cliente elige barbero, servicio y horario.”
- “Agenda del equipo, clientes y caja en un solo panel.”
- “Configuramos tu negocio contigo.”

No usar aún “te llenamos la agenda”, “cero ausencias”, “facturación electrónica” o “WhatsApp automático incluido” hasta tener evidencia y confirmar el funcionamiento.

### Contenido y adquisición

Crear páginas de aterrizaje separadas para barberías, peluquerías, uñas/pestañas y estética/masajes, en español, portugués e inglés. Cada página debe usar servicios, capturas y ejemplos del rubro; llevar a una demo o prueba y medir activación y pago.

Publicar tres piezas cortas por semana en cada canal prioritario: demo, problema operativo y caso de cliente con permiso. Trabajar Instagram, TikTok, YouTube Shorts, búsquedas de Google y grupos profesionales. Reutilizar el material en el sitio y WhatsApp Business. Formar alianzas con distribuidores, academias, proveedores de insumos, creadores y consultores de cada vertical. Usar campañas pagas globales solo con tracking por país/rubro; empezar con presupuesto de prueba y parar cualquier conjunto que no genere pruebas activadas y cobros.

### Equipo y presupuesto para alcanzar 100

- **Fundador:** cierre de demos clave, alianzas, producto y análisis semanal.
- **2 personas de ventas/SDR:** 75–80 contactos personalizados cada una por semana, seguimiento y demos calificadas.
- **1 responsable de crecimiento/contenido** (puede ser parcial): campañas y páginas en español, portugués e inglés; atribución y anuncios por vertical.
- **1 persona de onboarding/soporte** (puede ser parcial): alta, agenda publicada en 24 horas, primera reserva y revisión de los días 3/7/12.
- **Prueba de medios pagos:** reservar hasta USD 500 para las primeras dos semanas, dividido por rubro/país; liberar más presupuesto solo después de ver pagos reales y CAC. No financiar visitas o seguidores como objetivo aislado.
- **Límite de adquisición inicial:** buscar CAC de medios y referidos no mayor a USD 25–30 por local pago; mantener una planilla aparte con CAC completamente cargado, incluyendo horas comerciales y onboarding. Si el recupero supera tres meses o la retención del primer ciclo es mala, no aumentar presupuesto.

La meta 100 no es una meta de “posteos”: implica capacidad de contactar unas 150 cuentas por semana, dar 10–12 demos, configurar hasta 10–15 nuevas cuentas por semana en los picos y sostener soporte en tres idiomas. Si no existe ese equipo, usar 50 como meta del trimestre, mantener las campañas más rentables y contratar solo cuando el embudo esté convirtiendo.

## 8. Calendario de 90 días

### 9–22 de diciembre de 2026: preparar crecimiento multirrubro

- Excluir las cuentas demo de entrevistas de churn y aprender de los primeros clientes reales sobre activación y retención.
- Confirmar el código activo `VELSOIE30` con los primeros pilotos reales y registrar el precio posterior a la prueba.
- Documentar Nexorux LLC como entidad vendedora, confirmar la conciliación Stripe → Mercury y crear una matriz país → idioma → moneda → método → entidad que cobra → impuestos/soporte.
- Unificar la moneda inicial según el país y las funciones anunciadas por plan.
- Probar registro, pago de suscripción, cambio de plan, cancelación, email, recordatorio y reserva.
- Entrevistar al menos 3 negocios por cada uno de los 4 segmentos iniciales; preparar demos por rubro e idioma.
- Armar lista de 3.000 prospectos y crear las primeras páginas de aterrizaje sectoriales.
- **Resultado:** oferta clara, tracking, 10 pilotos comprometidos y 10 locales pagos acumulados; registrar reservas finales desde el primer día. Si el primer grupo todavía no está listo, priorizar activación y feedback antes de acelerar anuncios.

### 23 de diciembre–13 de enero: validar mensajes y activar adquisición

- Activar negocios de al menos tres verticales; ofrecer onboarding en español, inglés y portugués según capacidad real de soporte.
- Lanzar campañas chicas y separadas por vertical y país; no mezclar creatividades ni leads.
- Medir tiempo hasta primera reserva, porcentaje de reservas online, ausencias y minutos de administración.
- Pedir feedback en días 3 y 10; comunicar el precio posterior.
- **Resultado:** 25 locales pagos acumulados; al menos 250 reservas online en el mes y descubrir qué vertical activa más rápido.

### 14 de enero–10 de febrero: escalar canales que convierten

- Mantener captación global; llegar a 150–160 contactos personalizados por semana y 10–12 demos realizadas.
- Generar aproximadamente 600 visitas calificadas por semana a páginas del rubro y 20+ socios/referrers activos.
- Buscar 8–10 nuevos pagos por semana sumando web, ventas y alianzas; crear 4 casos con datos autorizados.
- Revisar cada viernes respuestas, demos, pruebas, cierres y motivos de pérdida.
- **Meta acumulada:** 60 locales pagos y 1.000 reservas online en el mes.

### 11 de febrero–9 de marzo: referidos y expansión controlada por mercado

- Ofrecer un mes de crédito por referido que pague.
- Repetir el canal y los verticales con menor CAC y mejor activación; abrir medios locales solo cuando alta, cobro, soporte, idioma e impuestos estén validados.
- Entrevistar los primeros clientes reales que no activen o cancelen y corregir los motivos observados.
- Mantener todos los rubros de cuidado personal que activen y paguen; pausar campañas que no superen umbrales de CAC y retención.
- **Meta final:** 100 cuentas pagas y 2.000 reservas online en el mes; piso 50/1.000 y stretch 150/3.000; 10 casos autorizados y datos de cobro/retención por país y vertical.

## 9. Métricas semanales

| Indicador | Meta inicial |
|---|---:|
| Visitas calificadas a páginas por rubro | 600–650/semana |
| Registro desde visita calificada | 10% objetivo |
| Agenda publicada entre nuevas cuentas | 60% en 24 h |
| Contactos personalizados salientes | 150–160/semana |
| Respuestas positivas | 22–24/semana |
| Demos realizadas | 10–12/semana |
| Socios/referrers activos al día 30 | 20 |
| Nuevos clientes pagos | 8–10/semana combinado |
| Primera reserva online | Dentro de 7 días |
| Reservas online realizadas por clientes finales | 20/local/mes de promedio; meta 2.000/mes con 100 locales |
| Cuenta activada a pago | 15% en el embudo digital; revisar al llegar a 100 activaciones |
| Retención mensual de locales pagos | Medir por cohortes; investigar cada baja |
| Cobros realmente recibidos | Conciliar semanalmente |
| Disponibilidad y errores | Health diario y alerta si falla |
| No-show | Medir antes/después por local |
| Reseñas | Solicitudes, respuestas y reseñas recibidas |

Al principio, activación, reservas y pagos reales importan más que seguidores o visitas.

## 10. Operación, seguridad y cumplimiento

### Prioridades técnicas

1. Activar Sentry u otra herramienta de errores con alertas.
2. Investigar los 78 reinicios acumulados de PM2 y definir una alerta.
3. Restaurar un backup en entorno aislado y medir recuperación; conservar copia fuera del VPS.
4. Ejecutar el backend con usuario de servicio y permisos mínimos en lugar de root.
5. Probar Stripe → Mercury y Mercado Pago de punta a punta; validar webhooks y conciliar factura, pago, payout y registro de Velsoie antes de pautar.
6. Definir una clave estable `PLATFORM_SMTP_ENCRYPTION_KEY` en el VPS o confirmar que `JWT_SECRET` se conserva al restaurar, para poder descifrar las credenciales SMTP guardadas.
7. Confirmar entrega real de email y WhatsApp. Ocultar de la oferta cualquier canal aún no operativo.
8. Definir horario, canal y tiempo de respuesta. No anunciar soporte 24/7 sin SLA.
9. Etiquetar los registros de demo y separar sus suscripciones, facturas y reservas de los indicadores comerciales reales.

### Protección de datos, impuestos y despliegue internacional

Velsoie trata nombres, teléfonos, correos, reservas y reseñas. La URCDP describe obligaciones de informar finalidad/uso, obtener y conservar consentimiento cuando corresponda, proteger los datos y registrar bases; su guía para empresas indica un plazo de 90 días desde el inicio cuando corresponde. Confirmar con asesoría uruguaya quién actúa como responsable/encargado, inscripción, privacidad, contrato de tratamiento, conservación y solicitudes de titulares. Fuentes: [URCDP — responsables](https://www.gub.uy/unidad-reguladora-control-datos-personales/node/654) y [guía para empresas](https://www.gub.uy/unidad-reguladora-control-datos-personales/comunicacion/publicaciones/guia-proteccion-datos-personales-para-empresas-especial-micro-pequenas-0).

DGI informa que el régimen de comprobantes electrónicos aplica desde 2025 a contribuyentes de IVA con excepciones específicas. Confirmar con contador cómo documenta Velsoie sus suscripciones y qué necesita cada barbería; no describir el POS como CFE. Mercury ofrece facturas comerciales, enlaces de pago y campos para impuestos, pero eso no determina por sí solo sales tax, IVA/CFE ni obligaciones fiscales en todos los países. La clasificación fiscal de Nexorux LLC depende del número de miembros y de cualquier elección tributaria. El IRS trata generalmente una LLC de un miembro como entidad no considerada separada, salvo elección distinta; si fuera una entidad estadounidense de un miembro, propiedad de una persona extranjera, y hubiera transacciones reportables, puede aplicar Form 5472 con pro forma Form 1120. Confirmar el caso concreto con asesor fiscal de EE. UU. y Uruguay. Cada nuevo país también requiere revisar impuestos indirectos, facturación, términos, reembolsos, privacidad y transferencias de datos antes de cobrar allí. La normativa europea puede aplicar a organizaciones fuera de la UE que ofrecen servicios a personas en la UE. Fuentes: [DGI — ingreso al régimen eFactura](https://www.gub.uy/direccion-general-impositiva/guia-ingreso-facturacion-electronica), [Comisión Europea — aplicación del GDPR](https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/application-gdpr_en), [IRS — clasificación de LLC](https://www.irs.gov/businesses/small-businesses-self-employed/limited-liability-company-llc), [IRS — instrucciones Form 5472](https://www.irs.gov/instructions/i5472), [Mercury — crear y enviar facturas](https://support.mercury.com/hc/en-us/articles/29647863093908-Creating-and-sending-an-invoice).

## 11. Riesgos

| Riesgo | Respuesta |
|---|---|
| Aún no hay uso real medido | Instrumentar el embudo de prospecto a pago, reservas y retención desde el lanzamiento. |
| Prueba y funciones con promesas distintas | Corregir sitio y comparar cada plan con sus permisos reales. |
| Recordatorios sin integración confirmada | Prueba por canal y por negocio; prometer solo lo habilitado. |
| POS confundido con factura fiscal | Aclaración comercial y alianza con proveedor habilitado. |
| Sin monitoreo de errores | Activar alertas y revisión diaria. |
| Backup sin restauración verificada | Ensayo de recuperación y copia externa. |
| Venta depende del fundador | Documentar demo, onboarding y seguimiento en las primeras 10 altas. |
| Competidores gratuitos | Vender configuración, equipo, marca, caja y soporte; no bajar precio por reflejo. |

## 12. Primeras diez acciones

1. Etiquetar las nueve cuentas conocidas como demos y empezar las métricas comerciales desde cero clientes reales.
2. Verificar la prueba estándar de 15 días, el cupón `VELSOIE30` de 30 días, precio posterior y presentación UYU/USD.
3. Confirmar que los planes y anuncios describen las funciones y el soporte que realmente están disponibles.
4. Terminar o verificar la pantalla de historial de reseñas del cliente, conectando la vista al API ya existente que incluye reseñas de varios negocios.
5. Probar pagos, email y WhatsApp de punta a punta; mantener la prueba SMTP del panel dirigida a `pedroprepelec@gmail.com`.
6. Acordar con contador el camino de eFactura para Velsoie y sus clientes.
7. Revisar privacidad, consentimiento, registro y contrato de tratamiento.
8. Restaurar un backup fuera de producción y definir responsable de incidentes.
9. Armar una lista deduplicada de 3.000 negocios y agendar 12 entrevistas iniciales, tres por vertical prioritario.
10. Activar 10 pilotos y operar el embudo para 100 locales pagos y 2.000 reservas mensuales; admitir clientes mundialmente y medir resultados por país y vertical.

## 13. Criterio de éxito al día 90

Velsoie estará lista para acelerar si al 9 de marzo de 2027 logra 100 locales pagos activos y 2.000 reservas online mensuales (50/1.000 es el piso; 150/3.000 el stretch), 60% de activación en 24 horas, al menos 15% de conversión de cuenta activada a pago, CAC recuperable en tres meses, 10 casos autorizados y cobros conciliados. Mantener campañas separadas por vertical y país; si el CAC o la retención no cumplen, detener ese segmento antes de sumar presupuesto.

## Fuentes y base del diagnóstico

- Producción consultada el 7 de diciembre de 2026; se volvió a verificar el endpoint de salud luego de los despliegues del 8–9 de diciembre. La auditoría de cuentas solo consideró datos agregados y demos; no se consultaron datos personales ni operaciones individuales de clientes. Nexorux LLC (Wyoming) y la conexión Stripe → Mercury fueron informadas por el propietario; no accedí a esos paneles.
- Código consultado: pagos/precios, reseñas por negocio y API del cliente, SMTP general y de profesionales, paneles de administración, y configuración de notificaciones.
- Competencia: [Bookza Uruguay](https://bookza.ai/uy/barberias), [Silla Libre](https://www.sillalibre.com/), [Fresha](https://www.fresha.com/es/pricing).
- Normativa: [DGI eFactura](https://www.gub.uy/direccion-general-impositiva/guia-ingreso-facturacion-electronica), [URCDP para responsables](https://www.gub.uy/unidad-reguladora-control-datos-personales/node/654), [guía URCDP para empresas](https://www.gub.uy/unidad-reguladora-control-datos-personales/comunicacion/publicaciones/guia-proteccion-datos-personales-para-empresas-especial-micro-pequenas-0).
