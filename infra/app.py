#!/usr/bin/env python3
import os
import aws_cdk as cdk
from sismoalerta_stack import SismoAlertaStack

app = cdk.App()
SismoAlertaStack(app, "SismoAlerta",
                 env=cdk.Environment(account=os.environ.get("CDK_DEFAULT_ACCOUNT"),
                                     region=os.environ.get("AWS_REGION", "us-east-2")),
                 description="SismoAlerta: prototipo académico de alerta sísmica temprana (no oficial)")
cdk.Tags.of(app).add("proyecto", "sismoalerta")
app.synth()
