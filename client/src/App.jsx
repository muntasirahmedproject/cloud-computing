import { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import io from 'socket.io-client';
import axios from 'axios';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
import { Sheet, Clock, LogOut, Calendar, User, Briefcase, ArrowLeft, Download, Filter, Trash2, Sun, Moon, RefreshCw, Camera } from 'lucide-react';
import { startOfWeek, endOfWeek, isWithinInterval, parseISO, format, addDays, isSameDay } from 'date-fns';

const BACKEND_URL = window.location.protocol + '//' + window.location.hostname + ':5001';
const socket = io(BACKEND_URL);

const to12h = (t) => {
    if(!t) return '--:--';
    const [h, m] = t.split(':').map(Number);
    return `${h % 12 || 12}:${m.toString().padStart(2,'0')} ${h >= 12 ? 'PM' : 'AM'}`;
};

const useDarkMode = () => {
  const [dark, setDark] = useState(localStorage.getItem('theme') === 'dark');
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('theme', dark ? 'dark' : 'light');
  }, [dark]);
  return [dark, setDark];
};

function Sidebar({ logs, liveSecs, logout, isAdmin, onBack }) {
    const [now, setNow] = useState(new Date());
    useEffect(() => { const t = setInterval(()=>setNow(new Date()), 1000); return ()=>clearInterval(t); }, []);
    const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const pastSecs = logs.filter(l => isWithinInterval(parseISO(l.date), { start: weekStart, end: endOfWeek(new Date(), {weekStartsOn:1}) }) && l.date !== todayStr).reduce((a, c) => a + c.active_seconds, 0);
    const totalSecs = pastSecs + liveSecs;
    const stats = [0,1,2,3,4].map(o => {
        const d = addDays(weekStart, o);
        const l = logs.find(lx => lx.date === format(d, 'yyyy-MM-dd'));
        let s = l ? l.active_seconds : 0;
        if(isSameDay(d, new Date())) s = liveSecs;
        return { day: format(d, 'EEE'), p: Math.min((s/28800)*100, 100) };
    });
    return (
        <div className="w-64 bg-white dark:bg-gray-900 h-screen fixed left-0 border-r dark:border-gray-800 flex flex-col justify-between z-20 transition-colors">
            <div className="p-6 font-black text-2xl dark:text-white uppercase flex items-center gap-2 tracking-tighter">
                <div className={`w-8 h-8 rounded flex items-center justify-center text-white ${isAdmin ? 'bg-indigo-600' : 'bg-green-600'}`}>{isAdmin ? 'A' : 'E'}</div> {isAdmin ? 'Admin' : 'Portal'}
            </div>
            <div className="p-5 bg-gray-50 dark:bg-gray-800 m-4 rounded-[2rem] shadow-xl border dark:border-gray-700 text-black dark:text-white">
                <p className="text-[10px] font-bold text-gray-400 uppercase mb-1">Week Total</p>
                <div className="text-4xl font-black mb-6">{Math.floor(totalSecs/3600)}:{(Math.floor(totalSecs%3600/60)).toString().padStart(2,'0')}</div>
                <div className="space-y-3 mb-6">{stats.map(s => (<div key={s.day} className="flex items-center gap-2"><span className="text-[10px] font-bold w-6">{s.day}</span><div className="flex-1 h-1.5 bg-gray-200 dark:bg-gray-950 rounded-full overflow-hidden"><div className="h-full bg-green-500" style={{width: `${s.p}%`}}></div></div></div>))}</div>
                <div className="bg-white/50 dark:bg-black/20 p-3 rounded-2xl text-center mb-4"><p className="text-[10px] font-bold text-indigo-500 uppercase">{format(now, 'MMM dd')}</p><p className="text-xl font-mono font-bold">{format(now, 'hh:mm:ss')}</p></div>
                <button onClick={isAdmin ? onBack : logout} className="w-full bg-gray-900 dark:bg-black text-white py-3 rounded-2xl font-bold flex items-center justify-center gap-2">{isAdmin ? <ArrowLeft size={16}/> : <LogOut size={16}/>} {isAdmin ? 'Return' : 'Logout'}</button>
            </div>
        </div>
    );
}

function EmployeeDashboard({ user, logout }) {
    const [clockedIn, setClockedIn] = useState(false);
    const [liveSecs, setLiveSecs] = useState(0);
    const [logs, setLogs] = useState([]);
    const [summary, setSummary] = useState('');
    const [dark, setDark] = useDarkMode();

    const fetchLogs = () => axios.get(`${BACKEND_URL}/api/my-logs`, { headers: { Authorization: localStorage.getItem('token') } }).then(res => setLogs(res.data));

    useEffect(() => {
        socket.emit('join', user.id);
        axios.get(`${BACKEND_URL}/api/today`, { headers: { Authorization: localStorage.getItem('token') } }).then(res => {
            setClockedIn(res.data.is_clocked_in); setLiveSecs(res.data.active_seconds); setSummary(res.data.summary || '');
        });
        fetchLogs();
        const heart = setInterval(() => { if(clockedIn) socket.emit('heartbeat', { userId: user.id, date: format(new Date(), 'yyyy-MM-dd') }); }, 5000);
        const sync = (p) => { if(p.userId === user.id) setLiveSecs(p.active_seconds); };
        socket.on('timer_update', sync);
        return () => { clearInterval(heart); socket.off('timer_update', sync); };
    }, [clockedIn, user.id]);

    const handleAttendance = async () => {
        await axios.post(`${BACKEND_URL}/api/attendance`, { action: clockedIn ? 'out' : 'in' }, { headers: { Authorization: localStorage.getItem('token') } });
        setClockedIn(!clockedIn); fetchLogs();
    };

    const downloadPDF = () => {
        const doc = new jsPDF(); doc.text(`Log: ${user.name}`, 15, 20);
        doc.autoTable({ startY: 30, head: [['Date', 'In', 'Out', 'Hours', 'Summary']], body: logs.map(l => [l.date, to12h(l.clock_in), to12h(l.clock_out), (l.active_seconds/3600).toFixed(2), l.summary]) });
        doc.save('Report.pdf');
    };

    return (
        <div className="flex bg-[#f9f9f9] dark:bg-[#0a0a0a] min-h-screen">
            <Sidebar logs={logs} liveTodaySeconds={liveSecs} logout={logout} />
            <div className="flex-1 ml-64 p-8">
                <div className="bg-white dark:bg-gray-800 p-6 rounded-[2rem] shadow-sm border dark:border-gray-700 flex justify-between items-center mb-8">
                    <div className="flex items-center gap-4"><div className="w-12 h-12 bg-green-500 rounded-full flex items-center justify-center text-white font-black">{user.name[0]}</div><div><h1 className="text-xl font-black dark:text-white uppercase">{user.name}</h1><p className="text-[10px] font-bold text-gray-400">{user.employeeId} • {user.department}</p></div></div>
                    <div className="flex gap-2"><button onClick={()=>setDark(!dark)} className="p-2 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-500">{dark ? <Sun size={18}/> : <Moon size={18}/>}</button><button onClick={downloadPDF} className="bg-indigo-600 text-white px-6 py-2 rounded-full font-black text-[10px] uppercase tracking-widest shadow-lg">Export</button></div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="bg-white dark:bg-gray-800 p-10 rounded-[2.5rem] shadow-2xl border dark:border-gray-700 text-center">
                        <div className={`w-24 h-24 mx-auto rounded-full flex items-center justify-center mb-6 ${clockedIn ? 'bg-green-100 text-green-500 animate-pulse' : 'bg-gray-100 text-gray-400'}`}><Clock size={40} /></div>
                        <p className="text-6xl font-mono font-black dark:text-white mb-8 tabular-nums">{(liveSecs/3600).toFixed(2)}h</p>
                        <button onClick={handleAttendance} className={`w-full py-4 rounded-2xl font-black text-white ${clockedIn ? 'bg-red-500' : 'bg-green-600'}`}>{clockedIn ? 'STOP' : 'START'}</button>
                    </div>
                    <div className="bg-white dark:bg-gray-800 p-8 rounded-[2.5rem] shadow-2xl border dark:border-gray-700">
                        <h2 className="text-xl font-black dark:text-white mb-4 uppercase">Tasks</h2>
                        <textarea className="w-full h-44 border-2 p-4 rounded-3xl dark:bg-gray-950 dark:border-gray-700 dark:text-white mb-4 resize-none" value={summary} onChange={e=>setSummary(e.target.value)} placeholder="Progress..."/>
                        <div className="flex gap-2"><button onClick={() => axios.post(`${BACKEND_URL}/api/report`, {date:format(new Date(),'yyyy-MM-dd'), summary}, {headers:{Authorization:localStorage.getItem('token')}}).then(()=>alert('Saved'))} className="flex-1 bg-blue-600 text-white py-3 rounded-2xl font-black">SAVE</button><button onClick={()=>setSummary('')} className="px-6 border-2 border-red-500 text-red-500 rounded-2xl font-black"><RefreshCw size={18}/></button></div>
                    </div>
                </div>
            </div>
        </div>
    );
}

function AdminDashboard({ logout }) {
    const [users, setUsers] = useState([]); const [selId, setSelId] = useState(null); const [dark, setDark] = useDarkMode();
    const fetch = () => axios.get(`${BACKEND_URL}/api/admin/users`, { headers: { Authorization: localStorage.getItem('token') } }).then(res => setUsers(res.data));
    useEffect(() => { fetch(); }, []);
    if (selId) return <AdminUserDetail userId={selId} onBack={() => { setSelId(null); fetch(); }} />;
    return (
        <div className="p-8 bg-[#f9f9f9] dark:bg-[#0a0a0a] min-h-screen text-black dark:text-white">
            <div className="flex justify-between items-center mb-10"><h1 className="text-4xl font-black uppercase italic">Control</h1><div className="flex gap-2"><button onClick={()=>setDark(!dark)} className="p-3 bg-white dark:bg-gray-800 rounded-full">{dark ? <Sun/> : <Moon/>}</button><button onClick={logout} className="bg-red-600 text-white px-8 py-2 rounded-full font-black text-xs">EXIT</button></div></div>
            <div className="bg-white dark:bg-gray-800 rounded-[3rem] shadow-2xl overflow-hidden border dark:border-gray-700">
                <table className="w-full text-left"><thead className="bg-gray-900 text-white uppercase text-[10px] tracking-widest"><tr><th className="p-6 px-10">Employee</th><th className="p-6 px-10">ID</th><th className="p-6 px-10 text-right">Action</th></tr></thead>
                <tbody className="divide-y dark:divide-gray-700">{users.filter(u=>u.role!=='admin').map(u => (
                    <tr key={u.id} className="hover:bg-gray-50 dark:hover:bg-gray-900"><td className="p-6 px-10 font-black">{u.name} <p className="text-[10px] text-gray-400 font-bold uppercase">{u.status}</p></td><td className="p-6 px-10 font-mono text-xs">{u.employeeId}</td><td className="p-6 px-10 text-right"><button onClick={()=>setSelId(u.id)} className="bg-black dark:bg-white dark:text-black text-white px-8 py-2 rounded-2xl text-[10px] font-black uppercase">Manage</button></td></tr>
                ))}</tbody></table>
            </div>
        </div>
    );
}

function AdminUserDetail({ userId, onBack }) {
    const [data, setData] = useState(null); const [tab, setTab] = useState('logs'); const [edit, setEdit] = useState({});
    const fetch = () => axios.get(`${BACKEND_URL}/api/admin/user/${userId}`, { headers: { Authorization: localStorage.getItem('token') } }).then(res => { setData(res.data); setEdit(res.data.user); });
    useEffect(() => { fetch(); }, [userId]);
    const approve = () => {
        const id = prompt('Emp ID:'); const dep = prompt('Dept:'); const rate = prompt('Rate $/hr:');
        if(id && dep) axios.post(`${BACKEND_URL}/api/admin/approve`, {userId, employeeId: id, department: dep, hourlyRate: rate}, {headers:{Authorization:localStorage.getItem('token')}}).then(onBack);
    };
    if(!data) return <div className="p-20 text-center font-black dark:text-white animate-pulse">LOADING...</div>;
    return (
        <div className="flex bg-gray-100 dark:bg-gray-900 min-h-screen text-black dark:text-white">
            <Sidebar logs={data.logs} liveTodaySeconds={0} isAdmin={true} onBack={onBack} />
            <div className="flex-1 ml-64 p-10">
                <div className="mb-10 flex justify-between items-center bg-white dark:bg-gray-800 p-8 rounded-[2.5rem] border dark:border-gray-700">
                    <div><h1 className="text-4xl font-black uppercase italic">{edit.name}</h1><p className="text-gray-400 font-bold uppercase text-[10px]">{edit.employeeId} • {edit.department}</p></div>
                    <div className="flex gap-4"><button onClick={()=>setTab('logs')} className={`px-8 py-3 rounded-2xl font-black text-[10px] ${tab==='logs'?'bg-indigo-600 text-white':'bg-gray-100 dark:bg-gray-900'}`}>LOGS</button><button onClick={()=>setTab('cfg')} className={`px-8 py-3 rounded-2xl font-black text-[10px] ${tab==='cfg'?'bg-indigo-600 text-white':'bg-gray-100 dark:bg-gray-900'}`}>CFG</button></div>
                </div>
                {tab === 'logs' ? (
                    <div className="bg-white dark:bg-gray-800 p-10 rounded-[3rem] border dark:border-gray-700">
                        <table className="w-full text-left text-sm"><thead className="text-gray-400 font-black text-[10px] border-b"><tr><th className="pb-3">Date</th><th className="pb-3">Hours</th><th className="pb-3 text-right">Earnings</th></tr></thead>
                        <tbody>{data.logs.map(l => (<tr key={l.id} className="border-b dark:border-gray-700"><td className="py-4 font-bold">{l.date}</td><td className="py-4 font-black text-green-500">{(l.active_seconds/3600).toFixed(2)}h</td><td className="py-4 text-right font-bold text-blue-500">${(l.active_seconds/3600*edit.hourlyRate).toFixed(2)}</td></tr>))}</tbody></table>
                    </div>
                ) : (
                    <div className="max-w-xl bg-white dark:bg-gray-800 p-10 rounded-[3.5rem] border dark:border-gray-700">
                        {edit.status==='pending' && <button onClick={approve} className="w-full bg-green-600 text-white py-4 rounded-3xl font-black mb-10 shadow-lg">ACTIVATE ACCOUNT</button>}
                        <div className="space-y-4">
                            <input className="w-full border-2 p-4 rounded-2xl dark:bg-gray-950" value={edit.name} onChange={e=>setEdit({...edit, name:e.target.value})} />
                            <div className="grid grid-cols-2 gap-4"><input className="border-2 p-4 rounded-2xl dark:bg-gray-950" value={edit.employeeId} onChange={e=>setEdit({...edit, employeeId:e.target.value})} /><input className="border-2 p-4 rounded-2xl dark:bg-gray-950" value={edit.hourlyRate} onChange={e=>setEdit({...edit, hourlyRate:e.target.value})} /></div>
                            <button onClick={()=>axios.put(`${BACKEND_URL}/api/admin/user/${userId}`, edit, {headers:{Authorization:localStorage.getItem('token')}}).then(()=>alert('Updated'))} className="w-full bg-indigo-600 text-white py-4 rounded-2xl font-black">APPLY</button>
                            <button onClick={()=>window.confirm('Delete?') && axios.delete(`${BACKEND_URL}/api/admin/user/${userId}`, {headers:{Authorization:localStorage.getItem('token')}}).then(onBack)} className="w-full text-red-500 font-bold text-xs uppercase mt-10">Permanently Remove User</button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

function App() {
    const [auth, setAuth] = useState(null);
    useEffect(() => { const u = localStorage.getItem('user'); const t = localStorage.getItem('token'); if (u && t) setAuth({ ...JSON.parse(u), token: t }); }, []);
    if(!auth) return <Login setAuth={(d)=>{setAuth(d); localStorage.setItem('token',d.token); localStorage.setItem('user',JSON.stringify(d));}} />;
    return (
        <BrowserRouter>
            <Routes>
                <Route path="/" element={<Navigate to={auth.role === 'admin' ? '/admin' : '/dashboard'} />} />
                <Route path="/admin" element={auth.role === 'admin' ? <AdminDashboard logout={()=>{localStorage.clear(); window.location.reload();}} /> : <Navigate to="/" />} />
                <Route path="/dashboard" element={auth.role === 'employee' ? <EmployeeDashboard user={auth} logout={()=>{localStorage.clear(); window.location.reload();}} /> : <Navigate to="/" />} />
            </Routes>
        </BrowserRouter>
    );
}

function Login({ setAuth }) {
  const [isR, setIsR] = useState(false); const [f, setF] = useState({ name: '', email: '', password: '' });
  const handle = async () => { try { const res = await axios.post(`${BACKEND_URL}${isR ? '/api/register' : '/api/login'}`, f); if(isR){ alert(res.data.message); setIsR(false); } else setAuth(res.data); } catch (e) { alert(e.response?.data?.error || 'Error'); } };
  return (
    <div className="flex justify-center items-center h-screen bg-[#0a0a0a]">
      <div className="bg-white dark:bg-gray-800 p-12 rounded-[4rem] shadow-2xl w-[450px] border dark:border-gray-700">
        <h1 className="text-5xl font-black mb-10 text-center dark:text-white uppercase tracking-tighter italic italic leading-none">{isR ? 'Join' : 'Portal'}</h1>
        <div className="space-y-4">
            {isR && <input className="w-full border-2 p-5 rounded-3xl dark:bg-gray-950 dark:text-white font-bold" placeholder="Name" onChange={e => setF({...f, name: e.target.value})} />}
            <input className="w-full border-2 p-5 rounded-3xl dark:bg-gray-950 dark:text-white font-bold" placeholder="Email" onChange={e => setF({...f, email: e.target.value})} />
            <input className="w-full border-2 p-5 rounded-3xl dark:bg-gray-950 dark:text-white font-bold" type="password" placeholder="Key" onChange={e => setF({...f, password: e.target.value})} />
        </div>
        <button onClick={handle} className="w-full bg-indigo-600 text-white font-black p-6 rounded-[2rem] mt-8 uppercase tracking-widest">Execute</button>
        <p className="mt-8 text-center text-gray-400 text-[10px] font-black cursor-pointer hover:text-indigo-500 uppercase tracking-widest" onClick={() => setIsR(!isR)}>{isR ? 'Login' : 'Request Access'}</p>
      </div>
    </div>
  );
}
export default App;