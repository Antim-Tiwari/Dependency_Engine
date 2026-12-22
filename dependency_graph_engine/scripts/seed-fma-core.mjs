const API_URL = process.env.API_URL ?? 'http://localhost:3000';

const NODES = [
  { name: 'PostgreSQL', type: 'DATABASE' },
  { name: 'Redis', type: 'DATABASE' },
  { name: 'InfluxDB', type: 'DATABASE' },
  { name: 'AWS SQS', type: 'QUEUE' },
  { name: 'Keycloak', type: 'EXTERNAL' },
  { name: 'AWS S3', type: 'EXTERNAL' },
  { name: 'Firebase FCM', type: 'EXTERNAL' },
  { name: 'SMTP Mailer', type: 'EXTERNAL' },
  { name: 'Azure MSAL / Teams', type: 'EXTERNAL' },
  { name: 'Jira', type: 'EXTERNAL' },
  { name: 'SharedModule', type: 'SERVICE' },
  { name: 'AuthModule', type: 'SERVICE' },
  { name: 'ProfileModule', type: 'SERVICE' },
  { name: 'OrganizationModule', type: 'SERVICE' },
  { name: 'EmployeeModule', type: 'SERVICE' },
  { name: 'ApprovalModule', type: 'SERVICE' },
  { name: 'AuditLogModule', type: 'SERVICE' },
  { name: 'MeetingModule', type: 'SERVICE' },
  { name: 'SupportModule', type: 'SERVICE' },
  { name: 'FileModule', type: 'SERVICE' },
  { name: 'MobileVersionModule', type: 'SERVICE' },
  { name: 'Mobile App', type: 'CLIENT' },
];

const EDGES = [
  // Infrastructure -> Modules
  ['PostgreSQL', 'SharedModule', 'HARD'],
  ['PostgreSQL', 'AuthModule', 'HARD'],
  ['PostgreSQL', 'ProfileModule', 'HARD'],
  ['PostgreSQL', 'OrganizationModule', 'HARD'],
  ['PostgreSQL', 'EmployeeModule', 'HARD'],
  ['PostgreSQL', 'ApprovalModule', 'HARD'],
  ['PostgreSQL', 'AuditLogModule', 'HARD'],
  ['PostgreSQL', 'MeetingModule', 'HARD'],
  ['PostgreSQL', 'SupportModule', 'HARD'],
  ['PostgreSQL', 'FileModule', 'HARD'],
  ['PostgreSQL', 'MobileVersionModule', 'HARD'],

  ['Keycloak', 'AuthModule', 'HARD'],
  ['Redis', 'SharedModule', 'SOFT'],
  ['InfluxDB', 'SharedModule', 'SOFT'],
  ['AWS SQS', 'SharedModule', 'HARD'],
  ['Firebase FCM', 'SharedModule', 'SOFT'],
  ['SMTP Mailer', 'SharedModule', 'SOFT'],
  ['Azure MSAL / Teams', 'SharedModule', 'SOFT'],
  ['AWS S3', 'FileModule', 'HARD'],
  ['Jira', 'SupportModule', 'SOFT'],

  // Internal Module -> Module (DAG order, primary direction chosen for forwardRef pairs)
  ['AuthModule', 'ProfileModule', 'HARD'],
  ['AuthModule', 'OrganizationModule', 'HARD'],
  ['AuthModule', 'EmployeeModule', 'HARD'],
  ['ProfileModule', 'OrganizationModule', 'HARD'],
  ['ProfileModule', 'MeetingModule', 'HARD'],
  ['ProfileModule', 'SupportModule', 'HARD'],
  ['EmployeeModule', 'SupportModule', 'HARD'],
  ['ProfileModule', 'ApprovalModule', 'HARD'],
  ['OrganizationModule', 'ApprovalModule', 'HARD'],
  ['AuditLogModule', 'ApprovalModule', 'HARD'],

  // Client
  ['MobileVersionModule', 'Mobile App', 'HARD'],
  ['Firebase FCM', 'Mobile App', 'SOFT'],
];

async function run() {
  const existingRes = await fetch(`${API_URL}/services`);
  const existing = await existingRes.json();
  const idByName = new Map(existing.map((s) => [s.name, s.id]));

  for (const node of NODES) {
    if (idByName.has(node.name)) continue;
    const res = await fetch(`${API_URL}/services`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(node),
    });
    if (!res.ok) {
      throw new Error(`Failed to create ${node.name}: ${await res.text()}`);
    }
    const created = await res.json();
    idByName.set(created.name, created.id);
    console.log(`+ Service: ${created.name}`);
  }

  for (const [sourceName, targetName, dependencyType] of EDGES) {
    const sourceServiceId = idByName.get(sourceName);
    const targetServiceId = idByName.get(targetName);
    const res = await fetch(`${API_URL}/dependencies`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceServiceId, targetServiceId, dependencyType }),
    });
    if (res.status === 409) {
      continue; // Already exists
    }
    if (!res.ok) {
      throw new Error(`Failed edge ${sourceName} -> ${targetName}: ${await res.text()}`);
    }
    console.log(`+ Edge: ${sourceName} -> ${targetName} (${dependencyType})`);
  }

  console.log('Done seeding FMA Core dependency graph!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

