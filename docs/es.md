# Engie France

Lleve su cuenta de cliente **Engie** (particulares, Francia) a Gladys: contratos de electricidad y gas, el consumo de cada día, el precio del kWh, las facturas y el saldo pendiente. La integración también aporta las **plantillas de contrato** de las ofertas Engie Elec Référence (Base y horas valle) y Elec Car (súper horas valle), para que Gladys calcule el coste de su consumo.

> Integración no oficial: Engie no publica ninguna API. Usa el mismo servicio que la aplicación móvil de Engie, como la integración de Home Assistant en la que se inspira. Engie puede cambiarlo en cualquier momento.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **Engie France** y pulse **Instalar**.
3. Espere a que arranque el contenedor: la integración aparece en la lista.

## Configuración

1. Abra la pestaña **Configuración** de la integración.
2. Introduzca el **correo** y la **contraseña** de su área de cliente Engie (los de la aplicación Engie) y guarde.
3. Pulse **Iniciar sesión**.
   - Si Engie pide un código de verificación, se lo envía (SMS o correo); con una aplicación de autenticación, ábrala. Introduzca el código en **Validar el código**.
   - El código solo se pide una vez: la sesión se guarda en el volumen `/data` de la integración y se renueva automáticamente.
4. Abra la pestaña **Descubrimiento** y añada los dispositivos.

El **intervalo de actualización** (6 horas por defecto, de 1 a 24) fija la frecuencia de lectura de la cuenta. Engie publica el consumo de un día al día siguiente: bastan unas pocas lecturas al día.

Otros botones de la página Configuración:

- **Actualizar ahora**: lee la cuenta en el acto;
- **Mostrar mis precios**: los precios del kWh y la suscripción que indica Engie, y la plantilla de contrato a elegir en Gladys;
- **Cerrar sesión**: olvida la sesión guardada.

## Dispositivos

| Dispositivo                                       | Valores                                                                                                                           |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **Engie – Compte …** (uno por cuenta de contrato) | Saldo pendiente, importe y fecha de la última factura, fecha de la próxima factura                                                |
| **Engie – Électricité (…)** (uno por contrato)    | Consumo diario (kWh), coste del día calculado por Engie, precio del kWh con IVA, suscripción mensual con IVA, nombre de la oferta |
| **Engie – Gaz (…)** (uno por contrato)            | Consumo diario de gas (kWh), coste del día, precio del kWh con IVA, suscripción mensual con IVA, nombre de la oferta              |

Los días se publican fechados en cuanto se añade el dispositivo, con el historial de los últimos 35 días. El día en curso nunca se publica: Engie lo completa al día siguiente.

## Contratos de energía: las plantillas de Engie

En Gladys, abra **Energía → Contratos**, cree un contrato en el dispositivo **Engie – Électricité** (o en su contador Linky si ya está en Gladys) y elija una de las plantillas de la integración:

| Plantilla                              | Precios a introducir                                                                                                      |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Engie Elec Référence – Base**        | precio del kWh, suscripción mensual                                                                                       |
| **Engie Elec Référence – Horas valle** | precios de horas punta y valle, franjas de horas valle, suscripción                                                       |
| **Engie Elec Car – Súper horas valle** | precios de horas punta, valle y súper valle, franjas de horas valle y súper valle (de 2 h a 6 h por defecto), suscripción |

Los precios dependen de su oferta y de su potencia contratada: el botón **Mostrar mis precios** da los que conoce Engie; si no, copie los de su factura.

Con un consumo diario, Gladys no sabe cómo se reparte un día entre horas punta y valle: para un cálculo exacto de las ofertas de horas valle y Elec Car, asocie el contrato a un contador que dé la curva de carga cada media hora (la integración Enedis o Téléinfo, por ejemplo).

**Gas**: los contratos de energía de Gladys solo calculan, por ahora, la electricidad. Por eso no hay plantilla de gas; el coste de cada día de gas es el que calcula Engie, publicado en el dispositivo de gas.

## Escenas y paneles

### Disparadores

| Disparador                     | Cuándo                                                       | Variables                                                      |
| ------------------------------ | ------------------------------------------------------------ | -------------------------------------------------------------- |
| **Nueva factura de Engie**     | Engie ha emitido una nueva factura (filtro: cuenta)          | importe, fecha, fecha de vencimiento, número, número de cuenta |
| **Nuevo día de consumo**       | Engie ha publicado un nuevo día (filtros: contrato, energía) | energía, día, consumo (kWh), coste (€)                         |
| **Saldo pendiente modificado** | El saldo de la cuenta ha cambiado (filtro: cuenta)           | nuevo saldo, saldo anterior, número de cuenta                  |
| **Sesión de Engie caducada**   | Engie ha cerrado la sesión: vuelva a iniciarla               | motivo                                                         |

En la instalación, la primera lectura solo registra el estado de la cuenta: las facturas ya emitidas no son «nuevas». Un reinicio nunca dispara dos veces el mismo evento.

### Acciones

- **Actualizar los datos de Engie**: lee la cuenta y devuelve el saldo, el importe y la fecha de la última factura y el número de contratos. No dispara ningún disparador, para que una escena nunca entre en bucle: de eso se encarga la siguiente lectura programada.
- **Obtener el último día de consumo** (electricidad o gas): devuelve el día, el consumo, el coste y el precio del kWh.

### Widget

El widget **Cuenta Engie** muestra el último día de electricidad y gas, el saldo pendiente, dos semanas de consumo en un gráfico, la última y la próxima factura, el precio del kWh y el estado de la conexión, con un botón **Actualizar**.

## Privacidad

La contraseña solo se envía a Engie. Los tokens de sesión se guardan en el volumen `/data` de la integración (un archivo que solo ella puede leer) y nunca aparecen en los registros.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad Gladys](https://community.gladysassistant.com) o abra una issue en el [repositorio de GitHub](https://github.com/prohand/gladys-engie-france/issues).
