#!/usr/bin/env node
import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';
import type { DependencyType, NodeType } from '../engine/types';

interface ScannedNode {
  name: string;
  type: NodeType;
}

interface ScannedEdge {
  sourceName: string;
  targetName: string;
  dependencyType: DependencyType;
}

interface InfraRule {
  packages: string[];
  nodeName: string;
  nodeType: NodeType;
  depType: DependencyType;
}

const INFRA_RULES: InfraRule[] = [
  { packages: ['pg', 'sequelize', 'typeorm', '@prisma/client'], nodeName: 'PostgreSQL', nodeType: 'DATABASE', depType: 'HARD' },
  { packages: ['mongoose', 'mongodb'], nodeName: 'MongoDB', nodeType: 'DATABASE', depType: 'HARD' },
  { packages: ['ioredis', 'redis'], nodeName: 'Redis', nodeType: 'DATABASE', depType: 'SOFT' },
  { packages: ['@influxdata/influxdb3-client'], nodeName: 'InfluxDB', nodeType: 'DATABASE', depType: 'SOFT' },
  { packages: ['@aws-sdk/client-sqs'], nodeName: 'AWS SQS', nodeType: 'QUEUE', depType: 'HARD' },
  { packages: ['bullmq', '@nestjs/bullmq', 'bull'], nodeName: 'BullMQ', nodeType: 'QUEUE', depType: 'HARD' },
  { packages: ['amqplib'], nodeName: 'RabbitMQ', nodeType: 'QUEUE', depType: 'HARD' },
  { packages: ['kafkajs'], nodeName: 'Kafka', nodeType: 'QUEUE', depType: 'HARD' },
  { packages: ['keycloak-connect', 'nest-keycloak-connect'], nodeName: 'Keycloak', nodeType: 'EXTERNAL', depType: 'HARD' },
  { packages: ['@aws-sdk/client-s3'], nodeName: 'AWS S3', nodeType: 'EXTERNAL', depType: 'HARD' },
  { packages: ['firebase-admin'], nodeName: 'Firebase FCM', nodeType: 'EXTERNAL', depType: 'SOFT' },
  { packages: ['nodemailer', '@nestjs-modules/mailer'], nodeName: 'SMTP Mailer', nodeType: 'EXTERNAL', depType: 'SOFT' },
  { packages: ['@azure/msal-node'], nodeName: 'Azure MSAL / Teams', nodeType: 'EXTERNAL', depType: 'SOFT' },
  { packages: ['stripe'], nodeName: 'Stripe', nodeType: 'EXTERNAL', depType: 'HARD' },
];

function walkFiles(dir: string, suffix: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, suffix, out);
    } else if (entry.name.endsWith(suffix)) {
      out.push(full);
    }
  }
  return out;
}

function extractModuleImports(filePath: string): {
  moduleName: string | null;
  importedModules: string[];
  usesDb: boolean;
  usesKeycloak: boolean;
  usesBull: boolean;
} {
  const code = fs.readFileSync(filePath, 'utf-8');
  const sourceFile = ts.createSourceFile(filePath, code, ts.ScriptTarget.Latest, true);

  let moduleName: string | null = null;
  const importedModules: string[] = [];
  let usesDb = false;
  let usesKeycloak = false;
  let usesBull = false;

  const collectIdentifiers = (node: ts.Node) => {
    if (ts.isIdentifier(node)) {
      const text = node.text;
      if (text === 'SequelizeModule' || text === 'TypeOrmModule') usesDb = true;
      else if (text === 'KeycloakConnectModule') usesKeycloak = true;
      else if (text === 'BullModule') usesBull = true;
      else if (text.endsWith('Module') && text !== 'ConfigModule' && text !== 'Module') {
        importedModules.push(text);
      }
    }
    ts.forEachChild(node, collectIdentifiers);
  };

  const visit = (node: ts.Node) => {
    if (ts.isClassDeclaration(node) && node.name) {
      const decorators = ts.getDecorators(node) ?? [];
      for (const dec of decorators) {
        if (
          ts.isCallExpression(dec.expression) &&
          ts.isIdentifier(dec.expression.expression) &&
          dec.expression.expression.text === 'Module'
        ) {
          moduleName = node.name.text;
          const arg = dec.expression.arguments[0];
          if (arg && ts.isObjectLiteralExpression(arg)) {
            for (const prop of arg.properties) {
              if (
                ts.isPropertyAssignment(prop) &&
                ts.isIdentifier(prop.name) &&
                prop.name.text === 'imports'
              ) {
                collectIdentifiers(prop.initializer);
              }
            }
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return { moduleName, importedModules, usesDb, usesKeycloak, usesBull };
}

export function scanProject(projectDir: string): {
  nodes: ScannedNode[];
  edges: ScannedEdge[];
} {
  const absDir = path.resolve(projectDir);
  const pkgPath = path.join(absDir, 'package.json');
  const nodesMap = new Map<string, ScannedNode>();
  const edgesMap = new Map<string, ScannedEdge>();

  const addNode = (name: string, type: NodeType) => {
    if (!nodesMap.has(name)) nodesMap.set(name, { name, type });
  };

  const addEdge = (sourceName: string, targetName: string, dependencyType: DependencyType) => {
    if (sourceName === targetName) return;
    const key = `${sourceName}->${targetName}`;
    if (!edgesMap.has(key)) {
      edgesMap.set(key, { sourceName, targetName, dependencyType });
    }
  };

  // 1. Scan package.json for infrastructure & external dependencies
  const detectedInfra: InfraRule[] = [];
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as {
      dependencies?: Record<string, string>;
    };
    const deps = new Set(Object.keys(pkg.dependencies ?? {}));
    for (const rule of INFRA_RULES) {
      if (rule.packages.some((p) => deps.has(p))) {
        addNode(rule.nodeName, rule.nodeType);
        detectedInfra.push(rule);
      }
    }
  }

  // 2. Scan NestJS *.module.ts files
  const moduleFiles = walkFiles(path.join(absDir, 'src'), '.module.ts');
  const parsedModules = moduleFiles
    .map(extractModuleImports)
    .filter((m): m is typeof m & { moduleName: string } => Boolean(m.moduleName));

  for (const mod of parsedModules) {
    addNode(mod.moduleName, 'SERVICE');
  }

  const rootTarget =
    parsedModules.find((m) => m.moduleName === 'SharedModule')?.moduleName ??
    parsedModules.find((m) => m.moduleName === 'AppModule')?.moduleName ??
    parsedModules[0]?.moduleName;

  for (const mod of parsedModules) {
    if (mod.usesDb && nodesMap.has('PostgreSQL')) {
      addEdge('PostgreSQL', mod.moduleName, 'HARD');
    }
    if (mod.usesKeycloak && nodesMap.has('Keycloak')) {
      addEdge('Keycloak', mod.moduleName, 'HARD');
    }
    if (mod.usesBull && nodesMap.has('BullMQ')) {
      addEdge('BullMQ', mod.moduleName, 'HARD');
    }

    for (const imp of mod.importedModules) {
      if (nodesMap.has(imp)) {
        // Provider (imp) -> Dependent (mod.moduleName)
        addEdge(imp, mod.moduleName, 'HARD');
      }
    }
  }

  // Connect remaining detected infra to SharedModule/AppModule if not already wired
  if (rootTarget) {
    for (const infra of detectedInfra) {
      const alreadyWired = Array.from(edgesMap.values()).some(
        (e) => e.sourceName === infra.nodeName,
      );
      if (!alreadyWired) {
        addEdge(infra.nodeName, rootTarget, infra.depType);
      }
    }
  }

  return {
    nodes: Array.from(nodesMap.values()),
    edges: Array.from(edgesMap.values()),
  };
}

async function main() {
  const args = process.argv.slice(2);
  const targetDir = args.find((a) => !a.startsWith('--')) ?? '.';

  const pushIdx = args.indexOf('--push');
  const pushUrl = pushIdx >= 0 ? args[pushIdx + 1] : null;
  const outIdx = args.indexOf('--out');
  const outFile = outIdx >= 0 ? args[outIdx + 1] : null;
  const replaceExisting = args.includes('--replace');

  const result = scanProject(targetDir);

  if (outFile) {
    fs.writeFileSync(outFile, JSON.stringify(result, null, 2));
    console.log(`Wrote ${result.nodes.length} nodes and ${result.edges.length} edges to ${outFile}`);
  }

  if (pushUrl) {
    const res = await fetch(`${pushUrl.replace(/\/$/, '')}/graph/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...result,
        allowCycles: true,
        replaceExisting,
      }),
    });
    if (!res.ok) {
      throw new Error(`Import failed (${res.status}): ${await res.text()}`);
    }
    const body = await res.json();
    console.log(JSON.stringify(body, null, 2));
    return;
  }

  if (!outFile) {
    console.log(JSON.stringify(result, null, 2));
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

