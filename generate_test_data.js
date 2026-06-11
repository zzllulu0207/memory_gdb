/**
 * Generate realistic test data for the GDB Memory Web Dashboard.
 * Creates container_stats.json and individual container detail JSON files.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const RESULT_DIR = path.join(__dirname, 'result');

// Ensure result directory exists
if (!fs.existsSync(RESULT_DIR)) {
    fs.mkdirSync(RESULT_DIR, { recursive: true });
}

// ── Configuration ──────────────────────────────────────────────
const NUM_PODS = 5;
const CONTAINERS_PER_POD = [4, 10];       // min, max per pod
const PROCESSES_PER_CONTAINER = [2, 25];   // min, max per container
const ARENAS_PER_PROCESS = [3, 8];         // min, max (excluding "Total")
const PARTITIONS_PER_PROCESS = [2, 5];

const POD_NAMES = [
    'payment-service', 'user-auth', 'order-engine',
    'notification-hub', 'data-sync-worker', 'api-gateway',
    'cache-cluster', 'search-indexer'
];

const COMM_NAMES = [
    'java', 'node', 'python3', 'nginx', 'redis-server',
    'mysqld', 'postgres', 'envoy', 'containerd', 'kubelet',
    'fluentd', 'prometheus', 'jaeger-agent', 'istio-proxy',
    'gunicorn', 'uvicorn', 'celery', 'sidecar', 'init'
];

const ARENA_NAMES = [
    'main', 'thread', 'jemalloc_rest', 'heap', 'nonheap',
    'code', 'stack', 'metaspace', 'compressed_class',
    'eden', 'survivor', 'tenured', 'humongous', 'archive'
];

const STATES = ['Running', 'Running', 'Running', 'Running', 'Exited', 'CrashLoopBackOff'];
const IMAGES = [
    'registry.internal/payment:v2.3.1',
    'registry.internal/auth:v1.5.0',
    'registry.internal/order-processor:v3.1.2',
    'registry.internal/notify:latest',
    'registry.internal/data-sync:v0.9.4',
    'registry.internal/gateway:20250601',
    'registry.internal/cache:7.0',
    'registry.internal/search:2.1',
];

let totalContainers = 0;

// ── Helpers ────────────────────────────────────────────────────

function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randFloat(min, max) {
    return Math.random() * (max - min) + min;
}

function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
}

function sample(arr, n) {
    const shuffled = [...arr].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, Math.min(n, arr.length));
}

function makeContainerId() {
    return crypto.randomBytes(32).toString('hex');
}

function fmtBytes(b) {
    if (b >= 1 << 30) return (b / (1 << 30)).toFixed(2) + ' GiB';
    if (b >= 1 << 20) return (b / (1 << 20)).toFixed(2) + ' MiB';
    if (b >= 1 << 10) return (b / (1 << 10)).toFixed(2) + ' KiB';
    return b + ' B';
}

// ── Generators ─────────────────────────────────────────────────

function generatePartition(pidx) {
    const num = randInt(...PARTITIONS_PER_PROCESS);
    const partitions = {};
    for (let i = 0; i < num; i++) {
        const zoneName = `zone_${pidx}_${i}`;
        const totalMb = randFloat(0.5, 200);
        const usedMb = totalMb * randFloat(0.3, 0.95);
        const freeMb = totalMb - usedMb;
        const chunks = randInt(1, 500);
        const detail =
`Memory zone ${zoneName}
  Total: ${totalMb.toFixed(1)} MiB | Used: ${usedMb.toFixed(1)} MiB | Free: ${freeMb.toFixed(1)} MiB
  Utilization: ${((usedMb / totalMb) * 100).toFixed(1)}%
  Chunks: ${chunks} | Fragmentation: ${randFloat(0, 60).toFixed(1)}%`;
        partitions[zoneName] = detail;
    }
    return partitions;
}

function generateProcess(pidx) {
    const pid = randInt(1000, 65000);
    const comm = pick(COMM_NAMES);

    const numArenas = randInt(...ARENAS_PER_PROCESS);
    const arenaNames = sample(ARENA_NAMES, numArenas);
    while (arenaNames.length < numArenas) {
        arenaNames.push(`arena_${arenaNames.length}`);
    }

    let totalSystem = 0;
    let totalInUse = 0;
    const arenas = [];

    for (const name of arenaNames) {
        const systemBytes = randInt(1048576, 536870912); // 1 MiB to 512 MiB
        const inUseBytes = Math.floor(systemBytes * randFloat(0.1, 0.98));
        arenas.push({
            name: name,
            system_bytes: systemBytes,
            in_use_bytes: inUseBytes
        });
        totalSystem += systemBytes;
        totalInUse += inUseBytes;
    }

    const maxMmapRegions = randInt(10, 5000);
    const maxMmapBytes = randInt(1048576, 2147483648);

    // Add Total arena
    arenas.push({
        name: 'Total',
        system_bytes: totalSystem,
        in_use_bytes: totalInUse,
        max_mmap_regions: maxMmapRegions,
        max_mmap_bytes: maxMmapBytes
    });

    const partition = generatePartition(pidx);

    return {
        pid: String(pid),
        comm: comm,
        arena: arenas,
        partition: partition
    };
}

function generateContainer(podName) {
    totalContainers++;
    const cid = makeContainerId();
    const suffix = ['main', 'worker', 'sidecar', 'init', 'proxy'][totalContainers % 5];
    const cname = `${podName}-${suffix}-${String(totalContainers).padStart(3, '0')}`;
    const memoryLimit = pick([256, 512, 1024, 2048, 4096, 8192]) * 1048576;
    const memoryUsage = Math.floor(randFloat(0.05, 0.95) * memoryLimit);

    const containerInfo = {
        container_id: cid,
        container_name: cname,
        pod_name: podName,
        state: pick(STATES),
        image: pick(IMAGES),
        created: `2026-06-${String(randInt(1, 10)).padStart(2, '0')}T${String(randInt(0, 23)).padStart(2, '0')}:${String(randInt(0, 59)).padStart(2, '0')}:${String(randInt(0, 59)).padStart(2, '0')}Z`,
        memory_usage_bytes: memoryUsage,
        memory_limit_bytes: memoryLimit,
        memory_usage_percent: Math.round((memoryUsage / memoryLimit) * 1000) / 10
    };

    // Generate processes
    const numProcesses = randInt(...PROCESSES_PER_CONTAINER);
    const processes = [];
    for (let i = 0; i < numProcesses; i++) {
        processes.push(generateProcess(i));
    }

    // Write container detail file
    const detailPath = path.join(RESULT_DIR, `${cid}.json`);
    fs.writeFileSync(detailPath, JSON.stringify({ processes }, null, 2), 'utf-8');
    const fileSize = fs.statSync(detailPath).size;

    console.log(`  Container: ${cname} (${numProcesses} processes, ${fmtBytes(fileSize)})`);

    return containerInfo;
}

// ── Main ───────────────────────────────────────────────────────

console.log('='.repeat(60));
console.log('GDB Memory - Test Data Generator');
console.log('='.repeat(60));

const containers = [];
const podNamesUsed = POD_NAMES.slice(0, NUM_PODS);

for (const pod of podNamesUsed) {
    const numContainers = randInt(...CONTAINERS_PER_POD);
    console.log(`\nPOD: ${pod} (${numContainers} containers)`);
    for (let i = 0; i < numContainers; i++) {
        containers.push(generateContainer(pod));
    }
}

// Write container_stats.json
const statsPath = path.join(RESULT_DIR, 'container_stats.json');
fs.writeFileSync(statsPath, JSON.stringify({ containers }, null, 2), 'utf-8');

const totalMemory = containers.reduce((s, c) => s + c.memory_usage_bytes, 0);
const totalLimit = containers.reduce((s, c) => s + c.memory_limit_bytes, 0);

console.log(`\n${'='.repeat(60)}`);
console.log(`Generated:`);
console.log(`  PODs:       ${NUM_PODS}`);
console.log(`  Containers: ${containers.length}`);
console.log(`  Total memory usage: ${fmtBytes(totalMemory)} / ${fmtBytes(totalLimit)}`);
console.log(`  Files written to: ${RESULT_DIR}`);
console.log(`${'='.repeat(60)}`);
