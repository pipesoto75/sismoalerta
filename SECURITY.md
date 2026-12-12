# Seguridad

Si encuentras una vulnerabilidad, por favor no abras un *issue* público. Escribe a andresfelipe.soto@utp.edu.co con los
detalles y te responderé lo antes posible.

Buenas prácticas del proyecto:
- Ninguna credencial de AWS se guarda en el repositorio; los servicios usan roles de IAM.
- Permisos de mínimo privilegio para cada servicio.
- Los archivos `.env` y de credenciales están excluidos en `.gitignore`.
