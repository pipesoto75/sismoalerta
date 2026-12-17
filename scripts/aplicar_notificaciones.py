"""Agrega al stack las notificaciones push (tabla, rutas y Lambdas), sin tocar lo demás. Se puede correr varias veces.

Va después de la ruta /onda (scripts/aplicar_onda.py) y necesita la capa que arma scripts/notificaciones.sh.
"""
p = "infra/sismoalerta_stack.py"
s = open(p, encoding="utf-8").read()
VIGIA = '''
# vigía del catálogo: cada minuto revisa los sismos nuevos del SGC y avisa según el umbral de cada teléfono
vigia = fn("VigiaSgc", "vigia_sgc", {"SUSCRIPCIONES": suscripciones.table_name, "PARAM_VAPID": "/sismoalerta/vapid_privada",
                                     "API_URL": api.url or ""}, segundos=60)
vigia.add_layers(capa_push)
suscripciones.grant_read_write_data(vigia)
vigia.add_to_role_policy(iam.PolicyStatement(actions=["ssm:GetParameter"], resources=[
    f"arn:aws:ssm:{self.region}:{self.account}:parameter/sismoalerta/vapid_privada"]))
events.Rule(self, "ReglaVigiaSgc", schedule=events.Schedule.rate(Duration.minutes(1)),
            targets=[targets.LambdaFunction(vigia, retry_attempts=0)])'''


def agregar_vigia(texto: str) -> str:
    if '"VigiaSgc"' in texto:
        print("El vigía del catálogo ya estaba en el stack.")
        return texto
    ls = texto.splitlines()
    j = next(n for n, l in enumerate(ls) if "targets.LambdaFunction(notificar" in l)
    sg2 = ls[j][: len(ls[j]) - len(ls[j].lstrip())]
    sg2 = sg2[:-12] if len(sg2) >= 12 else sg2      # la línea es continuación: volver a la sangría del bloque
    sangria = next(l[: len(l) - len(l.lstrip())] for l in ls if l.lstrip().startswith("notificar = fn("))
    ls[j + 1:j + 1] = [(sangria + l) if l else l for l in VIGIA.splitlines()]
    print("Vigía del catálogo agregado al stack.")
    return "\n".join(ls) + ("\n" if texto.endswith("\n") else "")


if '"Suscripciones"' in s:
    print("Las notificaciones ya estaban en el stack.")
    open(p, "w", encoding="utf-8").write(agregar_vigia(s))
    raise SystemExit
lineas = s.splitlines()
i = next((n for n, l in enumerate(lineas) if 'path="/onda"' in l), None)
if i is None:
    raise SystemExit("No encontré la ruta /onda: corra primero python3 scripts/aplicar_onda.py")
sg = lineas[i][: len(lineas[i]) - len(lineas[i].lstrip())]
bloque = f'''
# ---------- notificaciones push: avisan aunque la app esté cerrada (Web Push con VAPID)
suscripciones = ddb.Table(self, "Suscripciones", table_name="sismoalerta-suscripciones",
                          partition_key=ddb.Attribute(name="id", type=ddb.AttributeType.STRING),
                          billing_mode=ddb.BillingMode.PAY_PER_REQUEST, time_to_live_attribute="ttl",
                          removal_policy=RemovalPolicy.DESTROY)
suscribir = fn("Suscribir", "suscripcion", {{"SUSCRIPCIONES": suscripciones.table_name}})
suscripciones.grant_read_write_data(suscribir)
api.add_routes(path="/suscripcion", methods=[apigw.HttpMethod.POST],
               integration=integ.HttpLambdaIntegration("IntSuscribir", suscribir))
capa_push = lambda_.LayerVersion(self, "CapaPush", code=lambda_.Code.from_asset(os.path.join(os.path.dirname(__file__), "capa_push")),
                                 compatible_runtimes=[lambda_.Runtime.PYTHON_3_12],
                                 compatible_architectures=[lambda_.Architecture.ARM_64],
                                 description="cryptography para Web Push")
notificar = fn("Notificar", "notificar", {{"SUSCRIPCIONES": suscripciones.table_name,
                                          "PARAM_VAPID": "/sismoalerta/vapid_privada"}}, segundos=30)
notificar.add_layers(capa_push)
suscripciones.grant_read_write_data(notificar)
notificar.add_to_role_policy(iam.PolicyStatement(actions=["ssm:GetParameter"], resources=[
    f"arn:aws:ssm:{{self.region}}:{{self.account}}:parameter/sismoalerta/vapid_privada"]))
events.Rule(self, "ReglaNotificar", event_bus=bus,
            event_pattern=events.EventPattern(source=["sismoalerta.detector", "sismoalerta.prueba", "sismoalerta.admin"],
                                              detail_type=["SismoDetectado", "Simulacro"]),
            targets=[targets.LambdaFunction(notificar, retry_attempts=0)])'''
nuevas = [(sg + l) if l else l for l in bloque.splitlines()]
lineas[i + 1:i + 1] = nuevas
print("Notificaciones agregadas al stack.")
open(p, "w", encoding="utf-8").write(agregar_vigia("\n".join(lineas) + ("\n" if s.endswith("\n") else "")))
