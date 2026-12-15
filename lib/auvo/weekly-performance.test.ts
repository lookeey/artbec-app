import test from 'node:test';
import assert from 'node:assert/strict';
import {weeklyPerformance} from './weekly-performance.ts';

test('conta atendimentos finalizados por técnico de segunda a domingo, inclusive na virada do mês',()=>{
 const users=[{auvoId:1,name:'Ana'},{auvoId:2,name:'Bia'}];
 const rows=[
  {taskDate:'2026-11-30T09:00:00',taskStatus:5,auvoUserId:1},
  {taskDate:'2026-12-01T09:00:00',taskStatus:1,auvoUserId:1},
  {taskDate:'2026-12-06T09:00:00',taskStatus:5,auvoUserId:2},
  {taskDate:'2026-12-07T09:00:00',taskStatus:5,auvoUserId:1},
  {taskDate:'2026-12-07T09:00:00',taskStatus:5,auvoUserId:null},
 ];
 const weeks=weeklyPerformance(rows,users,'2026-12-01','2026-12-08');
 assert.deepEqual(weeks.map(week=>[week.start,week.end,week.finished,week.scheduled]),[['2026-12-01','2026-12-06',1,2],['2026-12-07','2026-12-08',2,2]]);
 assert.deepEqual(weeks[0].technicians.map(person=>[person.name,person.finished,person.scheduled]),[['Bia',1,1],['Ana',0,1]]);
 assert.deepEqual(weeks[1].technicians.map(person=>[person.name,person.finished]),[['Ana',1]]);
});
