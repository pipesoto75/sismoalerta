"""Agrega la ruta GET /onda (sismograma en vivo) al stack, sin tocar lo demás. Se puede correr varias veces."""
p = "infra/sismoalerta_stack.py"
s = open(p, encoding="utf-8").read()
if '"/onda"' in s:
    print("La ruta /onda ya estaba en el stack.")
else:
    ancla = next((l for l in s.splitlines() if 'path="/sismos"' in l), None)
    if not ancla:
        raise SystemExit("No encontré la ruta /sismos en el stack: avísame y lo agrego a mano.")
    sangria = ancla[: len(ancla) - len(ancla.lstrip())]
    nuevo = (ancla + f"\n{sangria}# forma de onda en vivo (respaldo del visor de sismogramas cuando el navegador no puede pedirla a EarthScope)"
             f'\n{sangria}onda = fn("Onda", "onda", {{}}, segundos=15)'
             f'\n{sangria}api.add_routes(path="/onda", methods=[apigw.HttpMethod.GET], integration=integ.HttpLambdaIntegration("IntOnda", onda))')
    s = s.replace(ancla, nuevo, 1)
    open(p, "w", encoding="utf-8").write(s)
    print("Ruta /onda agregada al stack.")
