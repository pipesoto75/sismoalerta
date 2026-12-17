"""Infraestructura de SismoAlerta para la demo (ruta crítica).

Kinesis -> detector en ECS Fargate -> EventBridge -> Lambda de difusión -> API Gateway WebSocket.
DynamoDB guarda el catálogo de sismos y las conexiones WebSocket.

Sin NAT Gateway (cuesta ~32 USD/mes): la tarea de Fargate corre en subred pública con IP pública.
"""
import csv, os
from aws_cdk import (Stack, Duration, RemovalPolicy, CfnOutput,
                     aws_kinesis as kinesis, aws_dynamodb as ddb, aws_events as events,
                     aws_events_targets as targets, aws_ec2 as ec2, aws_ecs as ecs, aws_logs as logs,
                     aws_lambda as lambda_, aws_apigatewayv2 as apigw, aws_apigatewayv2_integrations as integ,
                     aws_iam as iam, aws_ssm as ssm)
from aws_cdk.aws_ecr_assets import Platform
from constructs import Construct

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
LAMBDAS = os.path.join(os.path.dirname(__file__), "lambdas")
VIVO = os.path.join(RAIZ, "datos", "vivo", "estaciones_vivo.csv")


def selectores_vivo() -> str:
    """Estaciones públicas en vivo (las encuentra scripts/probar_vivo.py), como «RED_EST:CANAL,…»; solo EarthScope."""
    if not os.path.exists(VIVO):
        return ""
    with open(VIVO, newline="", encoding="utf-8") as f:
        return ",".join(f"{r['red']}_{r['estacion']}:{r['canal']}" for r in csv.DictReader(f) if r["fuente"] == "EarthScope")


class SismoAlertaStack(Stack):
    def __init__(self, scope: Construct, cid: str, **kw):
        super().__init__(scope, cid, **kw)

        # ---------- datos
        stream = kinesis.Stream(self, "Senales", stream_name="sismoalerta", shard_count=1,
                                stream_mode=kinesis.StreamMode.PROVISIONED, retention_period=Duration.hours(24))
        sismos = ddb.Table(self, "Sismos", table_name="sismoalerta-sismos",
                           partition_key=ddb.Attribute(name="pk", type=ddb.AttributeType.STRING),
                           sort_key=ddb.Attribute(name="sk", type=ddb.AttributeType.STRING),
                           billing_mode=ddb.BillingMode.PAY_PER_REQUEST, removal_policy=RemovalPolicy.DESTROY)
        conexiones = ddb.Table(self, "Conexiones", table_name="sismoalerta-conexiones",
                               partition_key=ddb.Attribute(name="id", type=ddb.AttributeType.STRING),
                               billing_mode=ddb.BillingMode.PAY_PER_REQUEST, time_to_live_attribute="expira",
                               removal_policy=RemovalPolicy.DESTROY)
        bus = events.EventBus(self, "Bus", event_bus_name="sismoalerta")

        # ---------- detector en Fargate
        vpc = ec2.Vpc(self, "Red", max_azs=2, nat_gateways=0,
                      subnet_configuration=[ec2.SubnetConfiguration(name="publica", subnet_type=ec2.SubnetType.PUBLIC)])
        cluster = ecs.Cluster(self, "Cluster", vpc=vpc, cluster_name="sismoalerta")
        tarea = ecs.FargateTaskDefinition(self, "TareaDetector", cpu=1024, memory_limit_mib=2048,
                                          runtime_platform=ecs.RuntimePlatform(
                                              cpu_architecture=ecs.CpuArchitecture.X86_64,
                                              operating_system_family=ecs.OperatingSystemFamily.LINUX))
        # una sola imagen para el detector y la ingesta
        imagen = ecs.ContainerImage.from_asset(RAIZ, platform=Platform.LINUX_AMD64,
                                               exclude=["infra", ".git", ".venv", "docs", "tests", "web", "datos/10ago", "app", "scripts", "*.zip"])
        contenedor = tarea.add_container("detector",
                            image=imagen,
                            command=["python", "-m", "sismoalerta.servicio_detector"],
                            environment={"STREAM": stream.stream_name, "BUS": bus.event_bus_name,
                                         "TABLA": sismos.table_name, "ESTACIONES": "datos/estaciones.csv",
                                         "AWS_REGION": self.region, "PARAM_MODO": "/sismoalerta/modo"},
                            logging=ecs.LogDrivers.aws_logs(stream_prefix="detector",
                                                            log_retention=logs.RetentionDays.ONE_WEEK))
        stream.grant_read(tarea.task_role)
        bus.grant_put_events_to(tarea.task_role)
        sismos.grant_write_data(tarea.task_role)
        ecs.FargateService(self, "Detector", cluster=cluster, task_definition=tarea, desired_count=1,
                           assign_public_ip=True, service_name="detector",
                           vpc_subnets=ec2.SubnetSelection(subnet_type=ec2.SubnetType.PUBLIC),
                           min_healthy_percent=0, circuit_breaker=ecs.DeploymentCircuitBreaker(rollback=True))
        # modo del detector: "demo" o "vivo" (lo cambia scripts/vivo.sh; el detector lo lee cada 30 s)
        modo = ssm.StringParameter(self, "Modo", parameter_name="/sismoalerta/modo", string_value="demo",
                                   description="demo (réplicas) o vivo (estaciones públicas por SeedLink)")
        modo.grant_read(tarea.task_role)

        # ---------- ingesta en vivo: estaciones públicas de EarthScope (parte de la red del SGC, Ecuador…) -> Kinesis.
        # Empieza APAGADA (0 tareas): se enciende con scripts/vivo.sh encender. 0,25 vCPU ≈ 9 USD/mes encendida.
        sel = selectores_vivo()
        if sel:
            t_ing = ecs.FargateTaskDefinition(self, "TareaIngesta", cpu=256, memory_limit_mib=512,
                                              runtime_platform=ecs.RuntimePlatform(
                                                  cpu_architecture=ecs.CpuArchitecture.X86_64,
                                                  operating_system_family=ecs.OperatingSystemFamily.LINUX))
            t_ing.add_container("ingesta", image=imagen,
                                command=["python", "-m", "sismoalerta.ingesta"],
                                environment={"STREAM": stream.stream_name, "SEEDLINK": "rtserve.earthscope.org:18000",
                                             "SELECTORES": sel, "AWS_REGION": self.region},
                                logging=ecs.LogDrivers.aws_logs(stream_prefix="ingesta", log_retention=logs.RetentionDays.ONE_WEEK))
            stream.grant_write(t_ing.task_role)
            ecs.FargateService(self, "Ingesta", cluster=cluster, task_definition=t_ing, desired_count=0,
                               assign_public_ip=True, service_name="ingesta",
                               vpc_subnets=ec2.SubnetSelection(subnet_type=ec2.SubnetType.PUBLIC), min_healthy_percent=0)

        # ---------- WebSocket
        def fn(nombre, archivo, env, segundos=10):
            return lambda_.Function(self, nombre, runtime=lambda_.Runtime.PYTHON_3_12,
                                    architecture=lambda_.Architecture.ARM_64, handler=f"{archivo}.handler",
                                    code=lambda_.Code.from_asset(LAMBDAS), timeout=Duration.seconds(segundos),
                                    memory_size=256, environment=env,
                                    log_retention=logs.RetentionDays.ONE_WEEK)
        env = {"CONEXIONES": conexiones.table_name}
        conectar = fn("Conectar", "conectar", env)
        desconectar = fn("Desconectar", "desconectar", env)
        conexiones.grant_write_data(conectar)
        conexiones.grant_write_data(desconectar)
        ws = apigw.WebSocketApi(self, "WebSocket", api_name="sismoalerta",
                                connect_route_options=apigw.WebSocketRouteOptions(
                                    integration=integ.WebSocketLambdaIntegration("IntConectar", conectar)),
                                disconnect_route_options=apigw.WebSocketRouteOptions(
                                    integration=integ.WebSocketLambdaIntegration("IntDesconectar", desconectar)))
        etapa = apigw.WebSocketStage(self, "Etapa", web_socket_api=ws, stage_name="demo", auto_deploy=True)
        # límite de mensajes: alcanza de sobra para un auditorio y frena a quien quiera inundar la tabla con reportes
        etapa.node.default_child.add_property_override(
            "DefaultRouteSettings", {"ThrottlingRateLimit": 100, "ThrottlingBurstLimit": 200})

        # ruta rápida: el detector también envía directo a los navegadores
        contenedor.add_environment("CONEXIONES", conexiones.table_name)
        contenedor.add_environment("WS_ENDPOINT", etapa.callback_url)
        conexiones.grant_read_data(tarea.task_role)
        ws.grant_manage_connections(tarea.task_role)

        difundir = fn("Difundir", "difundir", dict(env, ENDPOINT=etapa.callback_url))
        conexiones.grant_read_write_data(difundir)
        ws.grant_manage_connections(difundir)
        events.Rule(self, "ReglaSismo", event_bus=bus,
                    event_pattern=events.EventPattern(source=["sismoalerta.detector", "sismoalerta.prueba", "sismoalerta.admin"],
                                                      detail_type=["SismoDetectado", "Simulacro"]),
                    targets=[targets.LambdaFunction(difundir, retry_attempts=0)])

        # ---------- reportes de los teléfonos y panel de la charla
        reportar = fn("Reportar", "reportar", env)
        conexiones.grant_read_write_data(reportar)
        ws.add_route("reporte", integration=integ.WebSocketLambdaIntegration("IntReportar", reportar))

        clave = self.node.try_get_context("claveAdmin") or os.environ.get("SISMOALERTA_CLAVE_ADMIN", "")
        admin = fn("Admin", "admin", dict(env, BUS=bus.event_bus_name, CLAVE_ADMIN=clave))
        conexiones.grant_read_data(admin)
        bus.grant_put_events_to(admin)
        api = apigw.HttpApi(self, "ApiAdmin", api_name="sismoalerta-admin",
                            cors_preflight=apigw.CorsPreflightOptions(
                                allow_origins=["*"], allow_methods=[apigw.CorsHttpMethod.GET, apigw.CorsHttpMethod.POST],
                                allow_headers=["x-clave-admin", "content-type"], max_age=Duration.hours(1)))
        int_admin = integ.HttpLambdaIntegration("IntAdmin", admin)
        rutas_admin = [
            *api.add_routes(path="/admin/estado", methods=[apigw.HttpMethod.GET], integration=int_admin),
            *api.add_routes(path="/admin/prueba", methods=[apigw.HttpMethod.POST], integration=int_admin),
            *api.add_routes(path="/admin/simulacro", methods=[apigw.HttpMethod.POST], integration=int_admin)]
        # catálogo público de sismos recientes (SGC, con el USGS de respaldo)
        catalogo = fn("Catalogo", "sismos", {}, segundos=15)
        api.add_routes(path="/sismos", methods=[apigw.HttpMethod.GET], integration=integ.HttpLambdaIntegration("IntCatalogo", catalogo))
        # forma de onda en vivo (respaldo del visor de sismogramas cuando el navegador no puede pedirla a EarthScope)
        onda = fn("Onda", "onda", {}, segundos=15)
        api.add_routes(path="/onda", methods=[apigw.HttpMethod.GET], integration=integ.HttpLambdaIntegration("IntOnda", onda))

        # ---------- notificaciones push: avisan aunque la app esté cerrada (Web Push con VAPID)
        suscripciones = ddb.Table(self, "Suscripciones", table_name="sismoalerta-suscripciones",
                                  partition_key=ddb.Attribute(name="id", type=ddb.AttributeType.STRING),
                                  billing_mode=ddb.BillingMode.PAY_PER_REQUEST, time_to_live_attribute="ttl",
                                  removal_policy=RemovalPolicy.DESTROY)
        suscribir = fn("Suscribir", "suscripcion", {"SUSCRIPCIONES": suscripciones.table_name})
        suscripciones.grant_read_write_data(suscribir)
        api.add_routes(path="/suscripcion", methods=[apigw.HttpMethod.POST],
                       integration=integ.HttpLambdaIntegration("IntSuscribir", suscribir))
        capa_push = lambda_.LayerVersion(self, "CapaPush", code=lambda_.Code.from_asset(os.path.join(os.path.dirname(__file__), "capa_push")),
                                         compatible_runtimes=[lambda_.Runtime.PYTHON_3_12],
                                         compatible_architectures=[lambda_.Architecture.ARM_64],
                                         description="cryptography para Web Push")
        notificar = fn("Notificar", "notificar", {"SUSCRIPCIONES": suscripciones.table_name,
                                                  "PARAM_VAPID": "/sismoalerta/vapid_privada"}, segundos=30)
        notificar.add_layers(capa_push)
        suscripciones.grant_read_write_data(notificar)
        notificar.add_to_role_policy(iam.PolicyStatement(actions=["ssm:GetParameter"], resources=[
            f"arn:aws:ssm:{self.region}:{self.account}:parameter/sismoalerta/vapid_privada"]))
        events.Rule(self, "ReglaNotificar", event_bus=bus,
                    event_pattern=events.EventPattern(source=["sismoalerta.detector", "sismoalerta.prueba", "sismoalerta.admin"],
                                                      detail_type=["SismoDetectado", "Simulacro"]),
                    targets=[targets.LambdaFunction(notificar, retry_attempts=0)])

        # vigía del catálogo: cada minuto revisa los sismos nuevos del SGC y avisa según el umbral de cada teléfono
        vigia = fn("VigiaSgc", "vigia_sgc", {"SUSCRIPCIONES": suscripciones.table_name, "PARAM_VAPID": "/sismoalerta/vapid_privada",
                                             "API_URL": api.url or ""}, segundos=60)
        vigia.add_layers(capa_push)
        suscripciones.grant_read_write_data(vigia)
        vigia.add_to_role_policy(iam.PolicyStatement(actions=["ssm:GetParameter"], resources=[
            f"arn:aws:ssm:{self.region}:{self.account}:parameter/sismoalerta/vapid_privada"]))
        events.Rule(self, "ReglaVigiaSgc", schedule=events.Schedule.rate(Duration.minutes(1)),
                    targets=[targets.LambdaFunction(vigia, retry_attempts=0)])
        # límites: el catálogo lo abre todo el auditorio a la vez; el panel consulta cada 2 s y más que eso solo puede
        # ser alguien probando claves
        lento = {"ThrottlingRateLimit": 5, "ThrottlingBurstLimit": 20}
        api.default_stage.node.default_child.add_property_override(
            "DefaultRouteSettings", {"ThrottlingRateLimit": 50, "ThrottlingBurstLimit": 100})
        api.default_stage.node.default_child.add_property_override(
            "RouteSettings", {"GET /admin/estado": lento, "POST /admin/prueba": lento, "POST /admin/simulacro": lento})
        for r in rutas_admin:  # la etapa solo puede limitar rutas que ya existen
            api.default_stage.node.add_dependency(r)

        CfnOutput(self, "UrlApi", value=api.api_endpoint)
        CfnOutput(self, "UrlWebSocket", value=etapa.url)
        CfnOutput(self, "NombreStream", value=stream.stream_name)
        CfnOutput(self, "NombreBus", value=bus.event_bus_name)
        CfnOutput(self, "NombreCluster", value=cluster.cluster_name)
