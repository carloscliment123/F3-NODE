# F3 Node.js/Express 

## 1. Esquema del flujo

```mermaid
flowchart LR
    N[Navegador / curl] -- "localhost:8080" --> W["web (Nginx)<br/>puerto 80"]
    W -- "proxy_pass http://app:3000" --> A["app (Express)<br/>puerto 3000"]
```

Solo Nginx publica un puerto en el anfitrión (`8080:80`). Express queda en la red interna de Compose y Nginx lo localiza por su nombre de servicio (`app`) gracias al DNS interno.

**Completado del Dockerfile:**

```dockerfile
COPY server.js ./
COPY public ./public
```

**`EXPOSE` frente a `ports`:** `EXPOSE 3000` solo documenta el puerto en el que escucha la imagen y no abre nada hacia el anfitrión. `ports: "8080:80"` sí crea un mapeo entre el puerto del anfitrión y el del contenedor, y es lo que hace accesible la aplicación desde fuera.

## 2. Estado de los servicios y validación de Nginx

![docker compose ps](capturas/1.png)

- `app` → `3000/tcp`: el puerto está expuesto, pero **sin mapeo** (no hay `->`), así que no es accesible desde el anfitrión.
- `web` → `0.0.0.0:8080->80/tcp`: el puerto 8080 del anfitrión está publicado hacia el 80 de Nginx.

![nginx -t](capturas/2.png)

La sintaxis de la configuración es correcta. `depends_on` solo ordena el arranque y no garantiza que Express esté listo para recibir peticiones.

## 3. Formulario y saludo

![Formulario](capturas/formulario.png)
![Saludo](capturas/saludo.png)

## 4. Pruebas HTTP

| Prueba | Petición | Código | Captura |
|---|---|---|---|
| Formulario | `GET /` | 200 | ![](capturas/3.png) |
| Health | `GET /health` | 200 | ![](capturas/4.png) |
| CSS | `HEAD /style.css` | 200 | ![](capturas/5.png) |
| Saludo válido | `POST /saludo nombre=DAW` | 200 | ![](capturas/6.png) |
| Nombre vacío | `POST /saludo nombre=` | 400 | ![](capturas/7.png) |
| Ruta inexistente | `GET /noexiste` | 404 | ![](capturas/8.png) |

`/health` devuelve `{"status":"ok","service":"node"}`. El 400 lo genera la validación del servidor: en el navegador el atributo `required` impide enviar el campo vacío, pero con curl se puede, y Express lo rechaza igualmente.

## 5. Acceso externo e interno

![Acceso externo](capturas/9.png)
![Acceso interno](capturas/10.png)

| Origen | URL | Resultado |
|---|---|---|
| Anfitrión | `localhost:8080/health` | 200 (pasa por Nginx) |
| Anfitrión | `localhost:3000/health` | Falla: el puerto no está publicado |
| Contenedor `web` | `app:3000/health` | 200 (red interna + DNS de Compose) |

En la respuesta por el 8080 aparecen `Server: nginx/1.28.3` y `X-Powered-By: Express`. Responde Nginx, pero el contenido lo genera Express.

## 6. Cabeceras recibidas por Express

![Headers vía Nginx](capturas/11.png)
Petición directa al backend (`docker compose exec web wget -qO- http://app:3000/headers`):

```json
{"host":"app:3000","x-real-ip":null,"x-forwarded-for":null,"x-forwarded-proto":null}
```

| Cabecera | Mediante Nginx | Directamente |
|---|---|---|
| Host | `localhost` | `app:3000` |
| X-Real-IP | `172.24.0.1` | `null` |
| X-Forwarded-For | `172.24.0.1` | `null` |
| X-Forwarded-Proto | `http` | `null` |

- `Host`: conserva el host que pidió el cliente, en lugar de `app:3000`.
- `X-Real-IP`: la IP del cliente tal como la ve Nginx (aquí, la puerta de enlace de la red Docker).
- `X-Forwarded-For`: la cadena de IP por las que ha pasado la petición.
- `X-Forwarded-Proto`: el protocolo original (`http`/`https`).

## 7. Logs

![Logs](capturas/12.png)

| Petición | Servicio(s) | Método | Ruta | Código |
|---|---|---|---|---|
| curl /health | web + app | GET | /health | 200 |
| curl /saludo | web + app | POST | /saludo | 200 |
| curl /noexiste | web + app | GET | /noexiste | 404 |
| wget desde web | **solo app** | GET | /health | 200 |

Nginx registra la IP, la fecha, el protocolo, los bytes y el User-Agent. Express registra solo el método, la ruta y el código. La última petición solo aparece en Express porque `wget` se ejecuta dentro del contenedor `web` pero conecta directamente con `app:3000`

## 8. Incidencia 1: puerto incorrecto

Se cambia `proxy_pass` a `http://app:3999`. `nginx -t` lo da por válido:

![nginx -t con 3999](capturas/13.png)

![Logs del 502](capturas/14.png)

Nginx devuelve **502** con el error `connect() failed (111: Connection refused) ... upstream: "http://172.24.0.2:3999/health"`. Mientras Express sigue respondiendo (`app-1 | GET /health 200` desde el wget). El fallo está en la configuración del proxy: una sintaxis válida no garantiza la conectividad. Al restaurar `app:3000`, validar con `nginx -t` y recargar, `/health` vuelve a responder 200.

![Recuperación puerto](capturas/15.png)

## 9. Incidencia 2: caída de la aplicación

![ps -a](capturas/16.png)
![502](capturas/17.png)
![Logs](capturas/18.png)

Con `docker compose stop app`, Nginx sigue en marcha (`Up`) pero `app` aparece como `Exited`. Nginx responde **502** con `connect() failed (113: Host is unreachable)`, porque el contenedor ya no existe en la red. Tras `docker compose start app`, el servicio se recupera:

![Recuperación](capturas/19.png)

| | Puerto incorrecto | Caída de la app |
|---|---|---|
| Causa | Configuración de Nginx | Contenedor `app` parado |
| Express | En marcha | Parado |
| Error en el log | 111 Connection refused | 113 Host is unreachable |
| Solución | Corregir `proxy_pass` + reload | `start app` (+ reload si cambia la IP) |

El 404 lo genera Express (la ruta no existe). El 502 lo genera Nginx (no puede hablar con Express).

## 10. Limpieza

```bash
docker compose down
```