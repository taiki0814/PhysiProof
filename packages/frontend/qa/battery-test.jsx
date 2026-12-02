import React from 'react';
import {createRoot} from 'react-dom/client';
import AdminBatteryBenchmark from '../src/components/AdminBatteryBenchmark';
const battery=new EventTarget();Object.assign(battery,{level:.8,charging:new URLSearchParams(location.search).has('charging')});
const manual=new URLSearchParams(location.search).has('manual');
Object.defineProperty(navigator,'getBattery',{value:manual?undefined:async()=>battery});
// Isolate QA storage from real administrator experiments.
createRoot(document.getElementById('root')).render(<AdminBatteryBenchmark storageKey="foope_battery_tests_qa_fixture"/>);
