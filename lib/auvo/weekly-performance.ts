import {AuvoTaskStatus} from './types.ts';

type Task={taskDate:string;taskStatus:number;auvoUserId:number|null};
type User={auvoId:number;name:string};
export type WeeklyPerformance={start:string;end:string;finished:number;scheduled:number;technicians:{id:string;name:string;finished:number;scheduled:number}[]};

function monday(date:string){const day=new Date(`${date}T12:00:00Z`),offset=(day.getUTCDay()+6)%7;day.setUTCDate(day.getUTCDate()-offset);return day.toISOString().slice(0,10)}
function shift(date:string,days:number){const day=new Date(`${date}T12:00:00Z`);day.setUTCDate(day.getUTCDate()+days);return day.toISOString().slice(0,10)}

export function weeklyPerformance(tasks:Task[],users:User[],start:string,end:string):WeeklyPerformance[]{
 const names=new Map(users.map(user=>[user.auvoId,user.name]));
 const weeks:WeeklyPerformance[]=[];
 for(let week=monday(start);week<=end;week=shift(week,7)){
  const from=week<start?start:week,to=shift(week,6)>end?end:shift(week,6);
  const current=tasks.filter(task=>task.taskDate.slice(0,10)>=from&&task.taskDate.slice(0,10)<=to);
  const byUser=new Map<number,{id:string;name:string;finished:number;scheduled:number}>();
  for(const task of current){if(task.auvoUserId===null)continue;const person=byUser.get(task.auvoUserId)??{id:String(task.auvoUserId),name:names.get(task.auvoUserId)??`Usuário #${task.auvoUserId}`,finished:0,scheduled:0};person.scheduled++;if(task.taskStatus===AuvoTaskStatus.Finished)person.finished++;byUser.set(task.auvoUserId,person)}
  weeks.push({start:from,end:to,finished:current.filter(task=>task.taskStatus===AuvoTaskStatus.Finished).length,scheduled:current.length,technicians:[...byUser.values()].sort((a,b)=>b.finished-a.finished||a.name.localeCompare(b.name,'pt-BR'))});
 }
 return weeks;
}
