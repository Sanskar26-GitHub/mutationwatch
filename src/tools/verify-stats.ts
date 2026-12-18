import { readFileSync } from 'fs';

const report = JSON.parse(readFileSync('reports/mutation/mutation.json', 'utf-8'));

let total = 0;
let killed = 0;
let timeout = 0;
let survived = 0;
let noCoverage = 0;
let compileError = 0;
let runtimeError = 0;
let ignored = 0;
let pending = 0;

for (const filePath in report.files) {
    for (const m of report.files[filePath].mutants) {
        total++;
        switch (m.status) {
            case 'Killed': killed++; break;
            case 'Timeout': timeout++; break;
            case 'Survived': survived++; break;
            case 'NoCoverage': noCoverage++; break;
            case 'CompileError': compileError++; break;
            case 'RuntimeError': runtimeError++; break;
            case 'Ignored': ignored++; break;
            case 'Pending': pending++; break;
        }
    }
}

const detected = killed + timeout;
const undetected = survived + noCoverage;
const valid = detected + undetected;
const score = valid === 0 ? 0 : (detected / valid) * 100;

console.log('--- Raw Stats ---');
console.log(`Total: ${total}`);
console.log(`Killed: ${killed}`);
console.log(`Timeout: ${timeout}`);
console.log(`Survived: ${survived}`);
console.log(`NoCoverage: ${noCoverage}`);
console.log(`CompileError: ${compileError}`);
console.log(`RuntimeError: ${runtimeError}`);
console.log(`Ignored: ${ignored}`);
console.log(`Pending: ${pending}`);
console.log(`Detected: ${detected}`);
console.log(`Undetected: ${undetected}`);
console.log(`Valid: ${valid}`);
console.log(`Score: ${score.toFixed(2)}%`);
