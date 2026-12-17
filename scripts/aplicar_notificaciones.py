"""Agrega al stack las notificaciones push (tabla, rutas y Lambdas), sin tocar lo demás. Se puede correr varias veces.

Va después de la ruta /onda (scripts/aplicar_onda.py) y necesita la capa que arma scripts/notificaciones.sh.
"""
p = "infra/sismoalerta_stack.py"
s = open(p, encoding="utf-8").read()
if '"Suscripciones"' in s:
    print("Las notificaciones ya estaban en el stack.")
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
open(p, "w", encoding="utf-8").write("\n".join(lineas) + ("\n" if s.endswith("\n") else ""))
print("Notificaciones agregadas al stack.")
