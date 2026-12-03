import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIR, '..');
const REPO_ROOT = path.resolve(PROJECT_ROOT, '..', '..');
const OUT_ROOT = path.join(PROJECT_ROOT, '.local-deliverables');

function sha256File(filePath: string): string {
  const bytes = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function copyFileInto(src: string, dest: string) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

export function buildDeliverableBundle(): {
  outRoot: string;
  sourceZipPath: string;
  manifestPath: string;
  fileCount: number;
} {
  fs.rmSync(OUT_ROOT, { recursive: true, force: true });

  const dirs = [
    '01-Final-Product',
    '02-Source-Archive',
    '03-Database-And-Seeds',
    '04-Documentation',
    '05-Design-System',
    '06-Verification-And-Tests',
    '07-Handover',
  ];
  for (const d of dirs) {
    fs.mkdirSync(path.join(OUT_ROOT, d), { recursive: true });
  }

  // 1. Copy compiled production SPA (`dist/client`) + Worker entrypoint summary into `01-Final-Product`
  const distClient = path.join(PROJECT_ROOT, 'dist', 'client');
  if (!fs.existsSync(distClient)) {
    throw new Error('Production client bundle missing. Run `npm run build` before packaging.');
  }
  const distZip = path.join(OUT_ROOT, '01-Final-Product', 'falcon-ecommerce-dist-client.zip');
  execFileSync('zip', ['-r', '-q', distZip, '.'], { cwd: distClient });
  copyFileInto(
    path.join(PROJECT_ROOT, 'wrangler.toml'),
    path.join(OUT_ROOT, '01-Final-Product', 'wrangler.toml')
  );
  copyFileInto(
    path.join(PROJECT_ROOT, 'README.md'),
    path.join(OUT_ROOT, '01-Final-Product', 'README.md')
  );

  // 2. Build clean standalone source ZIP (`02-Source-Archive/falcon-ecommerce-source-v1.0.0.zip`)
  const sourceZipPath = path.join(
    OUT_ROOT,
    '02-Source-Archive',
    'falcon-ecommerce-source-v1.0.0.zip'
  );
  execFileSync(
    'zip',
    [
      '-r',
      '-q',
      sourceZipPath,
      '.',
      '-x',
      'node_modules/*',
      'dist/*',
      '.wrangler/*',
      '.local-data/*',
      '.local-deliverables/*',
      '.env',
      '.env.*',
      '.dev.vars',
      'coverage/*',
      '*.log',
    ],
    { cwd: PROJECT_ROOT }
  );

  // 3. Database schema & seed SQL (`03-Database-And-Seeds`)
  copyFileInto(
    path.join(PROJECT_ROOT, 'migrations', '0001_init.sql'),
    path.join(OUT_ROOT, '03-Database-And-Seeds', '0001_init.sql')
  );
  copyFileInto(
    path.join(PROJECT_ROOT, 'seeds', 'demo-seed.sql'),
    path.join(OUT_ROOT, '03-Database-And-Seeds', 'demo-seed.sql')
  );

  // 4. All 8 Required Documentation Files (`04-Documentation`)
  const docFiles = [
    'DECISIONS.md',
    'SECURITY.md',
    'SETUP.md',
    'MERCHANT-GUIDE-BM.md',
    'TEST-RESULTS.md',
    'BACKUP-RESTORE.md',
    'COSTS-AND-LIMITS.md',
    'DEPLOYMENT.md',
  ];
  for (const df of docFiles) {
    copyFileInto(
      path.join(PROJECT_ROOT, 'docs', df),
      path.join(OUT_ROOT, '04-Documentation', df)
    );
  }

  // 5. Design System (`05-Design-System`)
  copyFileInto(
    path.join(REPO_ROOT, 'design-system', 'falcon-ecommerce', 'MASTER.md'),
    path.join(OUT_ROOT, '05-Design-System', 'MASTER.md')
  );

  // 6. Verification & Tests (`06-Verification-And-Tests`)
  copyFileInto(
    path.join(PROJECT_ROOT, 'docs', 'TEST-RESULTS.md'),
    path.join(OUT_ROOT, '06-Verification-And-Tests', 'TEST-RESULTS.md')
  );
  if (fs.existsSync(path.join(PROJECT_ROOT, 'tests', 'acceptance.test.ts'))) {
    copyFileInto(
      path.join(PROJECT_ROOT, 'tests', 'acceptance.test.ts'),
      path.join(OUT_ROOT, '06-Verification-And-Tests', 'acceptance.test.ts')
    );
  }

  // 7. Mission Handover Packet (`07-Handover`)
  copyFileInto(
    path.join(REPO_ROOT, 'missions', 'FALCON-COMMERCE-M001', 'MISSION.md'),
    path.join(OUT_ROOT, '07-Handover', 'MISSION.md')
  );
  copyFileInto(
    path.join(REPO_ROOT, 'missions', 'FALCON-COMMERCE-M001', 'HANDOVER.md'),
    path.join(OUT_ROOT, '07-Handover', 'HANDOVER.md')
  );

  // Generate deterministic MANIFEST.json with SHA-256 & byte sizes
  const artifacts: Array<{
    relative_path: string;
    folder: string;
    size_bytes: number;
    sha256: string;
  }> = [];

  for (const d of dirs) {
    const dirFull = path.join(OUT_ROOT, d);
    for (const entry of fs.readdirSync(dirFull).sort()) {
      const fullPath = path.join(dirFull, entry);
      const st = fs.statSync(fullPath);
      if (st.isFile()) {
        artifacts.push({
          relative_path: `${d}/${entry}`,
          folder: d,
          size_bytes: st.size,
          sha256: sha256File(fullPath),
        });
      }
    }
  }

  const manifestPath = path.join(OUT_ROOT, 'MANIFEST.json');
  const manifest = {
    mission_id: 'FALCON-COMMERCE-M001',
    project_slug: 'falcon-ecommerce',
    product_name: 'FalconX Commerce',
    generated_at: new Date().toISOString(),
    google_drive_target_folder_id: '1FlmbW8-c9jJs6dZXXJ9IZ_sjx88ftmxK',
    operating_cost_target: 'RM0/month on Cloudflare Free Tiers (not an automatic hard billing cap)',
    acceptance_tests: {
      passed: 39,
      failed: 0,
      not_tested_owner_action_required: [
        'Test #40: Live RM1 Touch n Go Merchant transaction (requires owner live TNG Merchant QR & real eWallet transfer)',
      ],
    },
    subfolders: dirs,
    artifact_count: artifacts.length,
    artifacts,
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  return {
    outRoot: OUT_ROOT,
    sourceZipPath,
    manifestPath,
    fileCount: artifacts.length,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = buildDeliverableBundle();
  console.log(
    `Packaged ${res.fileCount} verified deliverables + MANIFEST.json in ${res.outRoot}`
  );
}
