import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import client from '../lib/hc';
import FoopeMark from '../components/FoopeMark';
import DashboardNavigation from '../components/DashboardNavigation';
import { useRunTelemetry } from '../lib/useRunTelemetry';
import {useRouteProposal} from '../lib/useRouteProposal';
import { hasNativeRunBridge, nativeRunCommand } from '../lib/nativeRun';
import { canRecordRunFix, getPendingRun, isTemporaryRunStatus, RUN_RETRY_DELAY, type RunPoint } from '../lib/onlineRunRecovery';
import { clearNativeGoogleIdentity } from '../lib/nativeGoogleIdentity';
import { clearNativeNotifications } from '../lib/nativeNotifications';
import { useNotificationSettingsModel } from '../components/NativeNotificationsProvider';
import NativeNotificationSettings from '../components/NativeNotificationSettings';
import { battleNotificationFromSearch, battleNotificationId, battleNotificationPath } from '../lib/battleNotificationNavigation';
import RunningCoursesPanel,{type CompletedCourseDraft} from '../components/RunningCoursesPanel';
import ChestTitlesSection from '../components/ChestTitlesSection';
import {runningCourseListSchema,type RunningCourse,type CourseRewardInventory} from '@my-app/shared';
import { mapChestSchema, personalizeUniform } from '@my-app/shared';
import type { ActivityMode, MapChest, UniformState, ProfileVitals, NativeRunState } from '@my-app/shared';

// Modular Sub-Components
import HomeHubSection from '../components/HomeHubSection';
import RPGStatsSection from '../components/RPGStatsSection';
import NotificationsCenter from '../components/NotificationsCenter';
import MealAnalysisSection from '../components/MealAnalysisSection';
import { DASHBOARD_MENUS, dashboardMenuVisibility, initialDashboardTab, type DashboardTab } from '../lib/dashboardMenus';
import { ExerciseSection } from '../components/ExerciseSection';
import { MapView } from '../components/MapViewSection';
import TerritoryPrivacySettings from '../components/TerritoryPrivacySettings';
import { ProfileModal } from '../components/ProfileModal';
import { ProfileTerritoryMap } from '../components/ProfileTerritoryMap';
import type { TerritoryMapVisibility } from '@my-app/shared';
import { RankingView } from '../components/RankingViewSection';
import { TeamModal } from '../components/TeamModal';
import { FriendSection } from '../components/FriendSection';
import { TeamSection } from '../components/TeamSection';
import UniformSection, { fetchUniformState } from '../components/UniformSection';
import {rankingResponseSchema,type RankingRow} from '@my-app/shared';
import AppIcon, { LegacyIcon } from '../components/AppIcon';

export const getUserAvatarSrc = (avatarId: string | null | undefined, avatarImage: string | null | undefined) => {
  if (avatarId === 'custom' && avatarImage) {
    return avatarImage;
  }
  if (avatarId && avatarId !== 'default' && avatarId !== 'custom') {
    return `/avatars/${avatarId}.png`;
  }
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="#243447"/><circle cx="32" cy="24" r="10" fill="#aec2d6"/><path d="M13 57v-5c0-11 8-18 19-18s19 7 19 18v5" fill="#aec2d6"/></svg>');
};

type TabType = DashboardTab;

const getDistanceMeters = (p1: [number, number], p2: [number, number]): number => {
  const R = 6371000;
  const dLat = (p2[0] - p1[0]) * Math.PI / 180;
  const dLng = (p2[1] - p1[1]) * Math.PI / 180;
  const a = 
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(p1[0] * Math.PI / 180) * Math.cos(p2[0] * Math.PI / 180) * 
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

const Dashboard: React.FC = () => {
  const mainPanel = useRef<HTMLElement>(null);
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<TabType>(() => initialDashboardTab(window.location.search));
  const [requestedBattleId, setRequestedBattleId] = useState(() => battleNotificationFromSearch(window.location.search));
  useEffect(() => {
    const openBattle = (event: Event) => {
      const id = battleNotificationId((event as CustomEvent).detail?.battleId);
      if (!id) return;
      setRequestedBattleId(id);
      setActiveTab('team');
      navigate(battleNotificationPath(id)!, { replace: true });
    };
    window.addEventListener('foope-open-team-battle', openBattle);
    return () => window.removeEventListener('foope-open-team-battle', openBattle);
  }, [navigate]);
  const [rankingPeriod, setRankingPeriod] = useState<'morning' | 'afternoon' | 'night' | 'all'>('all');
  const [rankingDuration, setRankingDuration] = useState<'daily' | 'weekly' | 'yearly' | 'all'>('all');
  const [ranking, setRanking] = useState<RankingRow[]>([]);
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [showMealMenu, setShowMealMenu] = useState(true);
  const [menuVisibility, setMenuVisibility] = useState<Record<string, boolean>>(() => dashboardMenuVisibility());
  const [rankingType, setRankingType] = useState<'individual' | 'team'>('individual');
  const [rankingTeamSearch, setRankingTeamSearch] = useState<string>('');
  const [rankingPlayerSearch, setRankingPlayerSearch] = useState<string>('');
  const [rankingFriendsOnly, setRankingFriendsOnly] = useState<boolean>(false);
  const [currentUser, setCurrentUser] = useState<{ 
    uid: string; 
    name: string; 
    avatar_id: string; 
    avatar_image?: string | null; 
    login_id?: string; 
    current_weight?: number | null;
    target_weight?: number | null;
    target_calories_burned?: number | null;
    target_calories_consumed?: number | null;
    gender?: string | null;
    age?: number | null;
    territory_map_visibility?: TerritoryMapVisibility;
    height?: number | null;
    level?: number;
    xp?: number;
    status_points?: number;
    stat_str?: number;
    stat_agi?: number;
    stat_def?: number;
    stat_vit?: number;
    role?: string | null;
    team_id?: string | null;
    team_name?: string | null;
    personal_total_distance_m?: number;
    team_contribution_distance_m?: number;
    legacy_distance_is_estimated?: number;
  } | null>(null);
  const nativeNotifications = useNotificationSettingsModel();
  useEffect(()=>{if(mainPanel.current)mainPanel.current.scrollTop=0;},[activeTab]);
  const [showTerritoryPrivacy,setShowTerritoryPrivacy]=useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showTerritoryProfile, setShowTerritoryProfile] = useState(false);
  const [uniformState, setUniformState] = useState<UniformState | null>(null);
  const [uniformError, setUniformError] = useState('');
  const uniformLoadId = useRef(0);
  const reloadUniforms = async () => {
    const loadId = ++uniformLoadId.current;
    setUniformError('');
    try {
      const state = await fetchUniformState();
      if (loadId === uniformLoadId.current) setUniformState(state);
      return loadId === uniformLoadId.current;
    } catch {
      if (loadId === uniformLoadId.current) setUniformError('ユニフォームを読み込めませんでした。接続状態を確認して再読み込みしてください。');
      return false;
    }
  };
  useEffect(() => {
    if (!currentUser) return;
    localStorage.setItem('physiproof_test_uid', currentUser.uid);
    setUniformState(null);
    void reloadUniforms();
    return () => { uniformLoadId.current += 1; };
  }, [currentUser?.uid, currentUser?.team_id]);
  const [todayMission, setTodayMission] = useState<any | null>(null);
  const [isClaimingMission, setIsClaimingMission] = useState(false);

  const [caloriesBurnedToday, setCaloriesBurnedToday] = useState(0);
  const [caloriesConsumedToday, setCaloriesConsumedToday] = useState(0);

  // --- Real-time Achievements unlocking notification toasts ---
  interface UnlockedAchievementToast {
    id: string;
    uniqueId: string;
    title: string;
    description: string;
    icon: string;
    visible: boolean;
  }
  const [activeAchievementToasts, setActiveAchievementToasts] = useState<UnlockedAchievementToast[]>([]);
  const [unlockedAchievements, setUnlockedAchievements] = useState<string[]>([]);

  const fetchAchievements = async () => {
    try {
      const res = await client.api.achievements.me.$get();
      if (res.ok) {
        const data = await res.json();
        setUnlockedAchievements((data as any).achievements.map((a: any) => a.achievement_id));
      }
    } catch (err) {
      console.error('Failed to fetch achievements:', err);
    }
  };

  useEffect(() => {
    fetchAchievements();
  }, []);

  const playAchievementSound = () => {
    try {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContextClass) return;
      const ctx = new AudioContextClass();
      const now = ctx.currentTime;

      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(523.25, now);
      osc1.frequency.exponentialRampToValueAtTime(1046.50, now + 0.15);
      gain1.gain.setValueAtTime(0.08, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);

      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(659.25, now + 0.05);
      osc2.frequency.exponentialRampToValueAtTime(1318.51, now + 0.25);
      gain2.gain.setValueAtTime(0.06, now + 0.05);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);

      osc1.start(now);
      osc1.stop(now + 0.4);
      osc2.start(now + 0.05);
      osc2.stop(now + 0.5);
    } catch (e) {
      console.error('Failed to play achievement sound:', e);
    }
  };

  const triggerAchievementUnlock = (achievements: any[]) => {
    if (!achievements || achievements.length === 0) return;

    achievements.forEach((ach, index) => {
      setTimeout(() => {
        playAchievementSound();
        const uniqueId = `${ach.id}-${Date.now()}-${index}`;
        const newToast: UnlockedAchievementToast = {
          id: ach.id,
          uniqueId,
          title: ach.title,
          description: ach.description,
          icon: ach.icon || '🏆',
          visible: true
        };

        setActiveAchievementToasts(prev => [...prev, newToast]);

        setTimeout(() => {
          setActiveAchievementToasts(prev => 
            prev.map(t => t.uniqueId === uniqueId ? { ...t, visible: false } : t)
          );
        }, 4000);

        setTimeout(() => {
          setActiveAchievementToasts(prev => 
            prev.filter(t => t.uniqueId !== uniqueId)
          );
        }, 4500);

        fetchAchievements();
      }, index * 600);
    });
  };

  // Run tracking states (Dashboard level to prevent unmounting tab tracking loss)
  const [isTracking, setIsTracking] = useState<boolean>(false);
  const [route, setRoute] = useState<[number, number][]>([]);
  const webRoute = useRef<RunPoint[]>([]);
  const [routeBreaks, setRouteBreaks] = useState<number[]>([]);
  const [runPaused, setRunPaused] = useState(false);
  const breakBeforeNextFix = useRef(false);
  const heartbeatReady = useRef(true);
  const lastWebResumeAt = useRef(0);
  const webDistance = useRef(0);
  const [trackingStartTime, setTrackingStartTime] = useState<number | null>(null);
  const [currentDistance, setCurrentDistance] = useState<number>(0);
  const [elapsedTime, setElapsedTime] = useState<number>(0);
  const nativeElapsed=useRef<{seconds:number;receivedAt:number}|null>(null);
  const [currentSpeed, setCurrentSpeed] = useState<number>(0);
  const [currentPos, setCurrentPos] = useState<[number, number] | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [watchId, setWatchId] = useState<number | null>(null);
  const [activityMode, setActivityMode] = useState<ActivityMode>('personal');
  const [runningSessionId, setRunningSessionId] = useState<string | null>(null);
  const routeProposal=useRouteProposal(currentUser?.uid??null,runningSessionId,isTracking);
  const [runningBattleId, setRunningBattleId] = useState<string | null>(null);
  const [runningChest, setRunningChest] = useState<MapChest | null>(null);
  const [courses,setCourses]=useState<RunningCourse[]>([]),[courseError,setCourseError]=useState(''),[selectedCourse,setSelectedCourse]=useState(''),[runningCourseId,setRunningCourseId]=useState<string|null>(null);
  const [courseDraft,setCourseDraft]=useState<CompletedCourseDraft|null>(null),[courseEquipment,setCourseEquipment]=useState<CourseRewardInventory|null>(null);
  const [chestTitle, setChestTitle] = useState<string | null>(null);
  useEffect(() => setChestTitle(null), [currentUser?.uid]);
  async function reloadCourses(){if(!currentUser)return;try{const res=await client.api.running.courses.$get();if(!res.ok)throw new Error('コース一覧を読み込めませんでした。');setCourses(runningCourseListSchema.parse(await res.json()).courses);setCourseError('');}catch(e){setCourseError(e instanceof Error?e.message:'読み込みに失敗しました。');}}
  useEffect(()=>{void reloadCourses();},[currentUser?.uid,isTracking]);
  const motion = useRunTelemetry(runningSessionId,isTracking,state=>{
    setRoute(state.route);setCurrentDistance(state.distance_m);
    setRouteBreaks(state.route_breaks ?? []);
    setRunPaused(state.connection_paused ?? false);
    setCurrentSpeed(0); // Native snapshots currently expose average pace, not an instantaneous GPS speed.
    nativeElapsed.current=state.elapsed_seconds===undefined?null:{seconds:state.elapsed_seconds,receivedAt:performance.now()};
    if(state.elapsed_seconds!==undefined)setElapsedTime(state.elapsed_seconds);
    const last=state.route[state.route.length-1];if(last)setCurrentPos(last);
  },message=>{
    setIsTracking(false);setRoute([]);setTrackingStartTime(null);setCurrentDistance(0);setElapsedTime(0);
    clearRunSession();alert(message);
  }, !!runningCourseId, !!runningChest);

  // Screen Wake Lock & Background Web Audio handles
  const wakeLockRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const silenceIntervalRef = useRef<any>(null);

  const startOnlineRun = async (battleId?: string, chest?: MapChest): Promise<string | null> => {
    if (runningSessionId) {
      setActiveTab('map');
      alert('現在の走行を終了してから、新しい走行を開始してください。');
      return null;
    }
    if (!currentUser || !navigator.onLine) {
      alert('オンライン接続が必要です。走行記録はオフラインでは開始できません。');
      return null;
    }
    try {
      const response = await client.api.running.sessions.$post({ json: { activity_mode: activityMode, battle_id: battleId,
        course_id: selectedCourse || undefined, chest_id: chest?.id } });
      const result = await response.json() as any;
      if (!response.ok || !result.success || !result.session_id) {
        alert(result.error || '走行を開始できませんでした。');
        return null;
      }
      try { await motion.start(result.session_id, !!selectedCourse || !!chest); }
      catch(error){
        await client.api.running.sessions[':id'].$delete({param:{id:result.session_id}}).catch(()=>undefined);
        alert(error instanceof Error?error.message:'実測歩数の計測を開始できませんでした。');return null;
      }
      setRunningSessionId(result.session_id);
      webRoute.current = [];
      webDistance.current = 0;
      setRouteBreaks([]);
      breakBeforeNextFix.current = false;
      heartbeatReady.current = true;
      setRunPaused(false);
      lastWebResumeAt.current = Date.now();
      localStorage.removeItem(`physiproof_run_breaks_${currentUser.uid}`);
      setRunningCourseId(selectedCourse||null);
      localStorage.setItem(`physiproof_run_course_id_${currentUser.uid}`,selectedCourse);
      setRunningBattleId(battleId ?? null);
      setRunningChest(chest ?? null);
      if (chest) localStorage.setItem(`physiproof_run_chest_${currentUser.uid}`, JSON.stringify(chest));
      else localStorage.removeItem(`physiproof_run_chest_${currentUser.uid}`);
      if (battleId) localStorage.setItem(`physiproof_run_battle_id_${currentUser.uid}`, battleId);
      else localStorage.removeItem(`physiproof_run_battle_id_${currentUser.uid}`);
      localStorage.setItem(`physiproof_run_session_id_${currentUser.uid}`, result.session_id);
      localStorage.setItem(`physiproof_run_activity_mode_${currentUser.uid}`, result.activity_mode);
      return result.session_id as string;
    } catch {
      alert('オンラインサーバーに接続できません。走行は開始されていません。');
      return null;
    }
  };

  const clearRunSession = () => {
    routeProposal.clear();
    motion.cancel();
    setRunningCourseId(null);
    setRunningChest(null);
    if (currentUser) localStorage.removeItem(`physiproof_run_chest_${currentUser.uid}`);
    if (currentUser) localStorage.removeItem(`physiproof_run_session_id_${currentUser.uid}`);
    if (currentUser) localStorage.removeItem(`physiproof_run_battle_id_${currentUser.uid}`);
    if (currentUser) {
      for (const part of ['is_tracking','route','start_time','distance','breaks']) {
        localStorage.removeItem(`physiproof_run_${part}_${currentUser.uid}`);
      }
    }
    setRouteBreaks([]);
    setRunPaused(false);
    setRunningSessionId(null);
    setRunningBattleId(null);
  };

  // Screen Wake Lockの取得
  const requestWakeLock = async () => {
    try {
      if ('wakeLock' in navigator) {
        wakeLockRef.current = await (navigator as any).wakeLock.request('screen');
        console.log('Screen Wake Lock acquired');
      }
    } catch (err) {
      console.error('Failed to acquire wake lock:', err);
    }
  };

  // Screen Wake Lockの解放
  const releaseWakeLock = async () => {
    if (wakeLockRef.current) {
      try {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
        console.log('Screen Wake Lock released');
      } catch (err) {
        console.error('Failed to release wake lock:', err);
      }
    }
  };

  // 無音オーディオ再生によるバックグラウンド維持の開始
  const startSilenceLoop = () => {
    try {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContextClass) return;

      const ctx = new AudioContextClass();
      audioContextRef.current = ctx;

      const playSilence = () => {
        if (!ctx || ctx.state === 'suspended') return;
        const buffer = ctx.createBuffer(1, 1, 22050);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(0);
      };

      // 初回再生
      playSilence();

      // 1.5秒ごとに無音再生を繰り返すことでサスペンドを回避
      silenceIntervalRef.current = setInterval(playSilence, 1500);
      console.log('Background Audio Keep-Alive started');
    } catch (err) {
      console.error('Failed to start silence loop:', err);
    }
  };

  // 無音オーディオ再生の停止
  const stopSilenceLoop = () => {
    if (silenceIntervalRef.current) {
      clearInterval(silenceIntervalRef.current);
      silenceIntervalRef.current = null;
    }
    if (audioContextRef.current) {
      try {
        audioContextRef.current.close();
      } catch (e) {}
      audioContextRef.current = null;
    }
    console.log('Background Audio Keep-Alive stopped');
  };

  // isTrackingの状態変化に応じて起動・解除
  useEffect(() => {
    if (isTracking && !motion.nativeActive) {
      requestWakeLock();
      startSilenceLoop();
    } else {
      releaseWakeLock();
      stopSilenceLoop();
    }
    return () => {
      releaseWakeLock();
      stopSilenceLoop();
    };
  }, [isTracking, motion.nativeActive]);


  const fetchTodayMission = async () => {
    try {
      const res = await client.api.missions.today.$get();
      if (res.ok) {
        const data = await res.json();
        const mission = (data as any).mission;
        setTodayMission(mission);
      }
    } catch (e) {
      console.error('Failed to fetch today mission:', e);
    }
  };

  const fetchUserProfile = async () => {
    try {
      const res = await client.api.users.me.$get();
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.user) {
          const dbUser = data.user;
          if (!dbUser.team_id && activityMode === 'team') {
            setActivityMode('personal');
            localStorage.setItem(`physiproof_run_activity_mode_${dbUser.id}`, 'personal');
          }
          setCurrentUser({
            uid: dbUser.id,
            name: dbUser.name,
            avatar_id: dbUser.avatar_id || 'default',
            avatar_image: dbUser.avatar_image || null,
            login_id: dbUser.login_id || '',
            current_weight: dbUser.current_weight || null,
            target_weight: dbUser.target_weight || null,
            target_calories_burned: dbUser.target_calories_burned || null,
            target_calories_consumed: dbUser.target_calories_consumed || null,
            gender: dbUser.gender || null,
            age: dbUser.age || null,
            territory_map_visibility: dbUser.territory_map_visibility ?? 'private',
            height: dbUser.height || null,
            level: dbUser.level || 1,
            xp: dbUser.xp || 0,
            status_points: dbUser.status_points || 0,
            stat_str: dbUser.stat_str || 10,
            stat_agi: dbUser.stat_agi || 10,
            stat_def: dbUser.stat_def || 10,
            stat_vit: dbUser.stat_vit || 10,
            role: dbUser.role,
            team_id: dbUser.team_id || null,
            team_name: dbUser.team_name || null,
            personal_total_distance_m: Number(dbUser.personal_total_distance_m || 0),
            team_contribution_distance_m: Number(dbUser.team_contribution_distance_m || 0),
            legacy_distance_is_estimated: Number(dbUser.legacy_distance_is_estimated || 0)
          } as any);

          const oldUserStr = localStorage.getItem('physiproof_user');
          const oldUser = oldUserStr ? JSON.parse(oldUserStr) : {};
          localStorage.setItem('physiproof_user', JSON.stringify({
            ...oldUser,
            userId: dbUser.id,
            name: dbUser.name,
            avatar_id: dbUser.avatar_id,
            avatar_image: dbUser.avatar_image,
            login_id: dbUser.login_id,
            role: dbUser.role,
            current_weight: dbUser.current_weight,
            target_weight: dbUser.target_weight,
            target_calories_burned: dbUser.target_calories_burned,
            target_calories_consumed: dbUser.target_calories_consumed,
            gender: dbUser.gender,
            age: dbUser.age,
            territory_map_visibility: dbUser.territory_map_visibility,
            height: dbUser.height,
            team_id: dbUser.team_id,
            team_name: dbUser.team_name,
            personal_total_distance_m: Number(dbUser.personal_total_distance_m || 0),
            team_contribution_distance_m: Number(dbUser.team_contribution_distance_m || 0),
            legacy_distance_is_estimated: Number(dbUser.legacy_distance_is_estimated || 0)
          }));
        }
      }
    } catch (e) {
      console.error('Failed to fetch user profile:', e);
    }
  };

  const claimTodayMission = async () => {
    if (!todayMission || isClaimingMission) return;

    setIsClaimingMission(true);
    try {
      const res = await client.api.missions.claim.$post({ json: { missionId: todayMission.id } });
      const result = await res.json();
      if (!res.ok) {
        throw new Error(('error' in result && result.error) || '報酬を受け取れませんでした。');
      }

      if ('newAchievements' in result && result.newAchievements) {
        triggerAchievementUnlock(result.newAchievements as any[]);
      }
      await Promise.all([fetchTodayMission(), fetchUserProfile()]);
    } catch (error) {
      alert(error instanceof Error ? error.message : '報酬を受け取れませんでした。');
    } finally {
      setIsClaimingMission(false);
    }
  };

  const fetchDailyCalorieBalances = async () => {
    try {
      const resEx = await client.api.exercises.me.$get({ query: { period: 'daily' } });
      if (resEx.ok) {
        const data = await resEx.json();
        const dailyStats = (data as any).stats || [];
        const burned = dailyStats.reduce((acc: number, s: any) => acc + (s.estimated_calories || 0), 0);
        setCaloriesBurnedToday(burned);
      }

      const resMeal = await client.api.meals.history.$get();
      if (resMeal.ok) {
        const data = await resMeal.json();
        const meals = (data as any).meals || [];
        const todayStr = new Date().toDateString();
        const consumed = meals
          .filter((m: any) => new Date(m.created_at).toDateString() === todayStr)
          .reduce((acc: number, m: any) => acc + (m.calories || 0), 0);
        setCaloriesConsumedToday(consumed);
      }
    } catch (e) {
      console.error('Failed to fetch daily calorie balance:', e);
    }
  };

  useEffect(() => {
    if (!window.visualViewport) return;
    const handleVVResize = () => {
      const vv = window.visualViewport!;
      const offset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      if (offset > 0) window.scrollTo(0, 0);
    };
    window.visualViewport.addEventListener('resize', handleVVResize);
    window.visualViewport.addEventListener('scroll', handleVVResize);
    return () => {
      window.visualViewport?.removeEventListener('resize', handleVVResize);
      window.visualViewport?.removeEventListener('scroll', handleVVResize);
    };
  }, []);

  useEffect(() => {
    const userData = localStorage.getItem('physiproof_user');
    if (!userData) {
      navigate('/login');
      return;
    }
    const parsed = JSON.parse(userData);
    const uid = parsed.userId;

    // Load basic cache first for instant feedback
    setCurrentUser({ 
      uid: uid, 
      name: parsed.name, 
      avatar_id: parsed.avatar_id || 'default',
      avatar_image: parsed.avatar_image || null,
      login_id: parsed.login_id || '',
      current_weight: parsed.current_weight || null,
      target_weight: parsed.target_weight || null,
      target_calories_burned: parsed.target_calories_burned || null,
      target_calories_consumed: parsed.target_calories_consumed || null,
      gender: parsed.gender || null,
      age: parsed.age || null,
      territory_map_visibility: parsed.territory_map_visibility ?? 'private',
      height: parsed.height || null,
      team_id: parsed.team_id || null,
      team_name: parsed.team_name || null,
      personal_total_distance_m: Number(parsed.personal_total_distance_m || 0),
      team_contribution_distance_m: Number(parsed.team_contribution_distance_m || 0)
    });
    const savedMode = localStorage.getItem(`physiproof_run_activity_mode_${uid}`);
    if (savedMode === 'personal' || savedMode === 'team') setActivityMode(savedMode);

    // Fresh profile details from DB
    fetchUserProfile();
    fetchDailyCalorieBalances();

    let restoreDisposed = false;
    let restoreTimer: number | undefined;
    const restoreOnlineSession = async () => {
      if (restoreDisposed) return;
      const sessionId = localStorage.getItem(`physiproof_run_session_id_${uid}`);
      setRunningBattleId(localStorage.getItem(`physiproof_run_battle_id_${uid}`));
      if (!sessionId) return;
      const pending = getPendingRun(uid, sessionId);
      if (!pending && localStorage.getItem(`physiproof_run_is_tracking_${uid}`) !== 'true') return;
      try {
        let native:NativeRunState|null=null;
        if (!pending && hasNativeRunBridge()) {
          native = await nativeRunCommand('snapshot');
          if ((native.available||native.background_supported) && (!native.active || native.error || native.session_id !== sessionId)) throw new Error('Native run stopped');
        }
        if (!pending) {
          const response = await client.api.running.sessions[':id'].heartbeat.$post({ param: { id: sessionId } }, {init:{signal:AbortSignal.timeout(8000)}}).catch(() => null);
          if (restoreDisposed) return;
          if (!response || isTemporaryRunStatus(response.status)) {
            restoreTimer = window.setTimeout(restoreOnlineSession, RUN_RETRY_DELAY);
            return;
          }
          if (!response.ok) throw new Error('Running session expired');
          const resume = await response.json();
          if ('next_sequence' in resume) motion.resumeSequence(resume.next_sequence);
        }
        if (restoreDisposed) return;
        const storedChest = mapChestSchema.safeParse(JSON.parse(localStorage.getItem(`physiproof_run_chest_${uid}`) ?? 'null'));
        setRunningChest(storedChest.success ? storedChest.data : null);
        setRunningSessionId(sessionId);
        setActiveTab('map');
        const savedCourse=localStorage.getItem(`physiproof_run_course_id_${uid}`)||'';setRunningCourseId(savedCourse||null);setSelectedCourse(savedCourse);
        const savedRoute = localStorage.getItem(`physiproof_run_route_${uid}`);
        webRoute.current = savedRoute ? JSON.parse(savedRoute) : [];
        const savedBreaks = JSON.parse(localStorage.getItem(`physiproof_run_breaks_${uid}`) ?? '[]') as number[];
        if (!native?.active && webRoute.current.length > 0) savedBreaks.push(webRoute.current.length);
        setRouteBreaks(savedBreaks);
        setRoute(native?.active?native.route:webRoute.current);
        const savedStartTime = localStorage.getItem(`physiproof_run_start_time_${uid}`);
        setTrackingStartTime(native?.started_at_ms??(savedStartTime ? Number(savedStartTime) : Date.now()));
        const savedDistance = localStorage.getItem(`physiproof_run_distance_${uid}`);
        webDistance.current = savedDistance ? Number(savedDistance) : 0;
        setCurrentDistance(native?.active?native.distance_m:webDistance.current);
        if(native?.active)motion.restore(native);
        else motion.updateFix(null);
        lastWebResumeAt.current = Date.now();
        setIsTracking(!pending);
      } catch {
        if (restoreDisposed) return;
        localStorage.removeItem(`physiproof_run_session_id_${uid}`);
        localStorage.removeItem(`physiproof_run_is_tracking_${uid}`);
        localStorage.removeItem(`physiproof_run_route_${uid}`);
        localStorage.removeItem(`physiproof_run_start_time_${uid}`);
        localStorage.removeItem(`physiproof_run_distance_${uid}`);
        localStorage.removeItem(`physiproof_run_breaks_${uid}`);
        localStorage.removeItem(`physiproof_run_battle_id_${uid}`);
        setRunningBattleId(null);
      }
    };
    void restoreOnlineSession();
    return () => { restoreDisposed = true; window.clearTimeout(restoreTimer); };
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    localStorage.setItem('physiproof_test_uid', currentUser.uid);
    fetchTodayMission();
    fetchDailyCalorieBalances();
    fetchSystemSettings();
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser) return;
    const timeoutId = window.setTimeout(() => {
      void fetchRanking();
    }, 300);
    return () => window.clearTimeout(timeoutId);
  }, [currentUser, rankingPeriod, rankingDuration, rankingType, rankingTeamSearch, rankingPlayerSearch, rankingFriendsOnly]);

  const fetchSystemSettings = async () => {
    try {
      const res = await client.api.settings.$get();
      if (res.ok) {
        const data = await res.json() as any;
        if (data.settings) {
          setMenuVisibility(dashboardMenuVisibility(data.settings));
          setShowMealMenu(data.settings.show_meal_menu !== 'false');
        }
      }
    } catch (e) {
      console.error('Failed to fetch settings:', e);
    }
  };

  const fetchRanking = async () => {
    const query: any = {
      period: rankingPeriod,
      duration: rankingDuration,
      type: rankingType,
      friends_only: rankingFriendsOnly ? 'true' : 'false'
    };
    if (rankingTeamSearch.trim()) query.team_name = rankingTeamSearch.trim();
    if (rankingType === 'individual' && rankingPlayerSearch.trim()) query.player_name = rankingPlayerSearch.trim();
    try {
      const res = await client.api.ranking.$get({ query });
      if (res.ok) {
        const data = await res.json() as any;
        setRanking(rankingResponseSchema.parse(data).ranking);
      }
    } catch (err) {
      console.error('Failed to fetch ranking:', err);
    }
  };

  const shouldWatchLocation = activeTab === 'map' || isTracking;

  useEffect(() => {
    if (!isTracking || !runningSessionId || motion.nativeActive) return;
    let disposed = false;
    let requestPending = false;
    let retryTimer: number | undefined;
    const pause = () => {
      heartbeatReady.current = false;
      setRunPaused(true);
      breakBeforeNextFix.current = true;
      motion.updateFix(null);
    };
    const retry = () => {
      window.clearTimeout(retryTimer);
      retryTimer = window.setTimeout(heartbeat, RUN_RETRY_DELAY);
    };
    const heartbeat = async () => {
      if (disposed || requestPending) return;
      if (!canRecordRunFix()) { pause(); retry(); return; }
      requestPending = true;
      try {
        const response = await client.api.running.sessions[':id'].heartbeat.$post({ param: { id: runningSessionId } }, {init:{signal:AbortSignal.timeout(8000)}});
        if (disposed) return;
        if (response.ok) {
          if (canRecordRunFix() && !heartbeatReady.current) {
            lastWebResumeAt.current = Date.now();
            heartbeatReady.current = true;
            setRunPaused(false);
          }
          return;
        }
        if (isTemporaryRunStatus(response.status)) { pause(); retry(); return; }
        setIsTracking(false);
        setRoute([]);
        setTrackingStartTime(null);
        setCurrentDistance(0);
        setElapsedTime(0);
        clearRunSession();
        alert('走行セッションの有効期限が切れました。通信環境を確認して、新しい走行を開始してください。');
      } catch {
        if (!disposed) { pause(); retry(); }
      } finally {
        requestPending = false;
      }
    };
    const connectionChanged = () => {
      if (!canRecordRunFix()) pause();
      else if (!heartbeatReady.current) void heartbeat();
    };
    const timer = window.setInterval(() => { void heartbeat(); }, 20_000);
    window.addEventListener('offline', connectionChanged);
    window.addEventListener('foope-run-connection', connectionChanged);
    window.addEventListener('physiproof-session-expired', pause);
    connectionChanged();
    return () => {
      disposed = true;
      window.clearInterval(timer);
      window.clearTimeout(retryTimer);
      window.removeEventListener('offline', connectionChanged);
      window.removeEventListener('foope-run-connection', connectionChanged);
      window.removeEventListener('physiproof-session-expired', pause);
    };
  }, [isTracking, runningSessionId, motion.nativeActive]);

  // Background Location GPS watch
  useEffect(() => {
    if (!currentUser) return;
    if (!shouldWatchLocation) return;
    if (motion.nativeActive && isTracking) return;
    if (!navigator.geolocation) return;

    const uid = currentUser.uid;

    const id = navigator.geolocation.watchPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        setCurrentPos([latitude, longitude]);

        if (isTracking) {
          if (!canRecordRunFix() || !heartbeatReady.current || position.timestamp < lastWebResumeAt.current) return;
          motion.updateFix({latitude,longitude,accuracy_m:Math.min(10000,position.coords.accuracy),captured_at_ms:position.timestamp,mocked:false});
          const previous = webRoute.current;
          const last = previous[previous.length - 1];
          const point: RunPoint = [latitude, longitude];
          if (breakBeforeNextFix.current && last) {
            setRouteBreaks(breaks => {
              const next = breaks.includes(previous.length) ? breaks : [...breaks, previous.length];
              localStorage.setItem(`physiproof_run_breaks_${uid}`, JSON.stringify(next));
              return next;
            });
          } else if (last) {
            if (last[0] === latitude && last[1] === longitude) return;
            webDistance.current += getDistanceMeters(last, point);
          }
          breakBeforeNextFix.current = false;
          webRoute.current = [...previous, point];
          setRoute(webRoute.current);
          setCurrentDistance(webDistance.current);
          localStorage.setItem(`physiproof_run_distance_${uid}`, String(webDistance.current));
          localStorage.setItem(`physiproof_run_route_${uid}`, JSON.stringify(webRoute.current));

          if (position.coords.speed !== null && position.coords.speed !== undefined) {
            setCurrentSpeed(position.coords.speed * 3.6);
          } else {
            setCurrentSpeed(0);
          }
        }
      },
      (err) => console.error('Dashboard GPS Error:', err),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 5000 }
    );
    setWatchId(id);

    return () => {
      if (id !== null) navigator.geolocation.clearWatch(id);
    };
  }, [currentUser, shouldWatchLocation, isTracking, motion.nativeActive]);

  // Background Device Orientation watch
  useEffect(() => {
    if (!currentUser) return;
    if (!shouldWatchLocation) return;

    const handleOrientation = (e: any) => {
      const compass = e.webkitCompassHeading || (e.alpha ? 360 - e.alpha : null);
      if (compass !== null) setHeading(compass);
    };

    if (window.DeviceOrientationEvent) {
      window.addEventListener('deviceorientation', handleOrientation, true);
    }

    return () => {
      window.removeEventListener('deviceorientation', handleOrientation);
    };
  }, [currentUser, shouldWatchLocation]);

  // Background Elapsed Time timer
  useEffect(() => {
    let intervalId: any;
    if (isTracking && trackingStartTime) {
      intervalId = setInterval(() => {
        const clock=motion.nativeActive?nativeElapsed.current:null;
        setElapsedTime(Math.max(0,Math.floor(clock?clock.seconds+(performance.now()-clock.receivedAt)/1000:(Date.now()-trackingStartTime)/1000)));
      }, 1000);
    } else {
      setElapsedTime(0);
    }
    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [isTracking, trackingStartTime,motion.nativeActive]);

  const handleLogout = async () => {
    if (runningSessionId) {
      alert('走行を終了して保存してからログアウトしてください。');
      return;
    }
    motion.cancel();
    await clearNativeNotifications();
    await client.api.auth.logout.$post({}, { init: { signal: AbortSignal.timeout(5000) } }).catch(() => undefined);
    await clearNativeGoogleIdentity().catch(() => undefined);
    localStorage.removeItem('physiproof_access_token');
    localStorage.removeItem('physiproof_user');
    localStorage.removeItem('physiproof_test_uid');
    localStorage.removeItem('physiproof_uniform_admin_token');

    if (currentUser) {
      const uid = currentUser.uid;
      localStorage.removeItem(`physiproof_run_is_tracking_${uid}`);
      localStorage.removeItem(`physiproof_run_route_${uid}`);
      localStorage.removeItem(`physiproof_run_start_time_${uid}`);
      localStorage.removeItem(`physiproof_run_distance_${uid}`);
    }

    setIsTracking(false);
    setRoute([]);
    setTrackingStartTime(null);
    setCurrentDistance(0);
    setElapsedTime(0);
    setCurrentSpeed(0);

    navigate('/login');
  };

  const handleSaveProfile = async (
    newName: string, 
    newAvatar: string, 
    newAvatarImage: string | null, 
    newLoginId?: string, 
    newPassword?: string,
    newAge?: number,
    visibility?: TerritoryMapVisibility,
  ) => {
    try {
      const payload: any = { 
        name: newName, 
        avatar_id: newAvatar,
        avatar_image: newAvatarImage
      };
      if (newLoginId) payload.login_id = newLoginId;
      if (newPassword) payload.password = newPassword;
      if (newAge !== undefined) payload.age = newAge;
      if (visibility !== undefined) payload.territory_map_visibility = visibility;

      const res = await client.api.users.me.$put({ json: payload });
      const result = await res.json();
      
      if (res.ok && 'success' in result && result.success) {
        if ((result as any).newAchievements) triggerAchievementUnlock((result as any).newAchievements);
        const updated = { 
          ...currentUser!,
          name: newName, 
          avatar_id: newAvatar,
          avatar_image: newAvatarImage,
          login_id: newLoginId || currentUser?.login_id,
          age: newAge ?? currentUser?.age,
          territory_map_visibility: visibility ?? currentUser?.territory_map_visibility,
        };
        setCurrentUser(updated);
        const oldUser = JSON.parse(localStorage.getItem('physiproof_user') || '{}');
        localStorage.setItem('physiproof_user', JSON.stringify({ 
          ...oldUser, 
          name: newName, 
          avatar_id: newAvatar,
          avatar_image: newAvatarImage,
          login_id: newLoginId || oldUser.login_id,
          age: newAge ?? oldUser.age,
          territory_map_visibility: visibility ?? oldUser.territory_map_visibility,
        }));
        setShowProfileModal(false);
        fetchRanking();
      } else {
        alert('プロフィールの更新に失敗しました: ' + ((result as any).error || '不明なエラー'));
      }
    } catch (e) {
      console.error(e);
      alert('エラーが発生しました');
    }
  };

  const handleVitalsSaved = (vitals: ProfileVitals) => {
    setCurrentUser(user => user ? { ...user, ...vitals } : user);
    // A full device cache must not turn a successful server save into a failure.
    try {
      const cached = JSON.parse(localStorage.getItem('physiproof_user') || '{}');
      localStorage.setItem('physiproof_user', JSON.stringify({ ...cached, ...vitals }));
    } catch { /* The next profile fetch reads the authoritative server values. */ }
  };

  if (!currentUser) return null;
  const activeUniform = uniformState
    ? activityMode === 'team' && uniformState.team
      ? personalizeUniform(uniformState.team.design, uniformState.team.personalization)
      : uniformState.personal.design
    : null;

  return (
    <div className={`pp-app-shell pp-tab-${activeTab}`} style={{ fontFamily: "'Inter', 'Outfit', sans-serif", backgroundColor: '#030303', color: '#fff', height: '100dvh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <style>{`
        @keyframes pulseGlow {
          0% { fill-opacity: 0.3; stroke-width: 2.5; filter: drop-shadow(0 0 4px rgba(0,255,136,0.6)); }
          50% { fill-opacity: 0.45; stroke-width: 4; filter: drop-shadow(0 0 12px rgba(0,255,136,0.9)); }
          100% { fill-opacity: 0.3; stroke-width: 2.5; filter: drop-shadow(0 0 4px rgba(0,255,136,0.6)); }
        }
        @keyframes pulseGlowOther {
          0% { fill-opacity: 0.15; stroke-width: 1.5; filter: drop-shadow(0 0 3px rgba(255,0,127,0.4)); }
          50% { fill-opacity: 0.3; stroke-width: 2.5; filter: drop-shadow(0 0 8px rgba(255,0,127,0.7)); }
          100% { fill-opacity: 0.15; stroke-width: 1.5; filter: drop-shadow(0 0 3px rgba(255,0,127,0.4)); }
        }
        @keyframes pulse {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.05); opacity: 0.8; }
        }
        @keyframes dotPulse {
          0% { content: ''; }
          33% { content: '.'; }
          66% { content: '..'; }
          100% { content: '...'; }
        }
        .dot-pulse-animation::after {
          content: '';
          animation: dotPulse 1.5s infinite steps(4);
        }
        .own-territory { animation: pulseGlow 4s infinite ease-in-out; transition: all 0.3s ease; }
        .other-territory { animation: pulseGlowOther 5s infinite ease-in-out; transition: all 0.3s ease; }
        .own-territory:hover { fill-opacity: 0.55 !important; stroke-width: 4.5 !important; cursor: pointer; }
        .other-territory:hover { fill-opacity: 0.4 !important; stroke-width: 3 !important; cursor: pointer; }

        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: #050505; }
        ::-webkit-scrollbar-thumb { background: #1a1a1a; border-radius: 10px; }
        ::-webkit-scrollbar-thumb:hover { background: #333; }

        .pp-username { display: none; }
        .pp-top-bar {
          background: rgba(5, 5, 5, 0.85); border-bottom: 1px solid rgba(255,255,255,0.06);
          padding: 0.6rem 1.2rem; z-index: 100;
          display: flex; align-items: center; justify-content: space-between;
          backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px);
          height: 56px;
          box-sizing: border-box;
          flex-shrink: 0;
        }
        .pp-main {
          flex: 1;
          overflow-y: auto;
          -webkit-overflow-scrolling: touch;
          padding: 1rem 1rem 80px;
          width: 100%;
          box-sizing: border-box;
        }
        .pp-section-header { padding: 0.2rem 1rem 0.6rem; text-align: center; }
        .pp-section-header h2 { font-size: 1.15rem; font-weight: 800; margin: 0 0 0.2rem; letter-spacing: 0.05em; text-transform: uppercase; }
        .pp-content-card {
          background: rgba(15, 15, 15, 0.6);
          border-radius: 24px;
          border: 1px solid rgba(255, 255, 255, 0.04);
          padding: 1.2rem;
          box-shadow: 0 12px 40px rgba(0,0,0,0.5);
          backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
        }

        @media (min-width: 768px) {
          .pp-username { display: inline !important; }
          .pp-bottom-nav { display: none; }
          .pp-desktop-tabs { display: flex !important; min-width: 0; overflow-x: auto; }
          .pp-desktop-tabs > button { flex-shrink: 0; }
          .pp-main { padding: 2rem 2rem 2rem; max-width: 1200px; margin: 0 auto; overflow-y: auto; }
          .pp-section-header h2 { font-size: 1.6rem; }
          .pp-content-card { padding: 2rem; border-radius: 28px; }
          .pp-exercise-grid { grid-template-columns: 1fr 1fr !important; }
          .pp-predict-grid { grid-template-columns: 1fr 1fr !important; }
          .pp-meal-layout { flex-direction: row !important; }
          .pp-meal-upload { flex: 0 0 350px !important; width: auto !important; }
          .pp-meal-result { flex: 1 !important; }
          .pp-pfc-grid { grid-template-columns: repeat(4, 1fr) !important; }
        }

        .pp-chat-container {
          display: flex;
          flex-direction: column;
          box-sizing: border-box;
          padding: 1rem;
          position: relative;
        }
        @media (max-width: 767px) {
          .pp-chat-container {
            position: fixed;
            top: 56px;
            bottom: calc(64px + env(safe-area-inset-bottom, 0px));
            left: 0;
            right: 0;
            height: auto;
            border-radius: 0 !important;
            border-left: none !important;
            border-right: none !important;
            border-bottom: none !important;
            border-top: 1px solid rgba(255,255,255,0.06) !important;
            background: rgba(10, 10, 10, 0.95) !important;
            z-index: 99;
          }
        }
        @media (min-width: 768px) {
          .pp-chat-container {
            height: calc(100dvh - 240px) !important;
            max-height: 780px !important;
            max-width: 800px !important;
            margin: 0 auto !important;
            border-radius: 28px !important;
          }
        }
      `}</style>

      {/* --- Compact Top Bar --- */}
      <div className="pp-top-bar">
        <div style={{display:'flex',alignItems:'center',gap:8,flexShrink:0}}>
        <FoopeMark size={36}/>
        <h1 className="pp-brand-title"><FoopeWordmark/></h1>
        </div>

        {/* Desktop-only tabs */}

        <div className="pp-header-actions" style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
          <NotificationsCenter currentUser={currentUser} />

          <button
            onClick={() => setShowProfileModal(true)}
            aria-label="プロフィールを編集"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'none', border: 'none', cursor: 'pointer', padding: 0, WebkitTapHighlightColor: 'transparent' }}
          >
            <img
              src={getUserAvatarSrc(currentUser.avatar_id, currentUser.avatar_image)}
              style={{ width: '32px', height: '32px', borderRadius: '50%', border: '2px solid #00ff88', objectFit: 'cover', boxShadow: '0 0 10px rgba(0,255,136,0.3)' }}
              alt="avatar"
            />
            <span className="pp-username" style={{ fontSize: '0.8rem', color: '#00ff88', fontWeight: 'bold' }}>{currentUser.name}</span>
          </button>
          {currentUser.role === 'admin' && (
            <Link
              to="/admin"
              className="pp-compact-action" aria-label="管理画面" title="管理画面"
              style={{
                color: '#ff007f',
                textDecoration: 'none',
                fontSize: '0.75rem',
                border: '1px solid rgba(255,0,127,0.3)',
                backgroundColor: 'rgba(255,0,127,0.08)',
                padding: '4px 10px',
                borderRadius: '8px',
                fontWeight: 'bold',
                marginRight: '0.4rem',
                transition: '0.2s',
                boxShadow: '0 0 10px rgba(255,0,127,0.1)'
              }}
              onMouseEnter={e => e.currentTarget.style.backgroundColor = 'rgba(255,0,127,0.2)'}
              onMouseLeave={e => e.currentTarget.style.backgroundColor = 'rgba(255,0,127,0.08)'}
            >
              <AppIcon name="admin" /> <span className="pp-header-action-label">管理画面</span>
            </Link>
          )}
          <button
            onClick={handleLogout}
            className="pp-compact-action" aria-label="ログアウト" title="ログアウト"
            style={{ backgroundColor: 'rgba(255,68,68,0.1)', color: '#ff4444', border: '1px solid rgba(255,68,68,0.2)', fontSize: '0.75rem', fontWeight: 'bold', cursor: 'pointer', padding: '4px 10px', borderRadius: '8px', transition: '0.2s', WebkitTapHighlightColor: 'transparent' }}
            onMouseEnter={e => e.currentTarget.style.backgroundColor = 'rgba(255,68,68,0.2)'}
            onMouseLeave={e => e.currentTarget.style.backgroundColor = 'rgba(255,68,68,0.1)'}
          >
            <span className="pp-header-action-label">ログアウト</span><span className="pp-header-action-short" aria-hidden="true"><AppIcon name="logout"/></span>
          </button>
        </div>
      </div>

      {/* --- Main Content Area --- */}
      <main
        ref={mainPanel}
        className={`pp-main ${activeTab === 'home' ? 'pp-main-home' : ''}`}
      >
        {activeTab !== 'home' && (
          <div className="pp-section-header">
            <h2 style={{ background: 'linear-gradient(90deg, #fff, #888)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', fontFamily: "'Share Tech Mono', monospace" }}>
              {activeTab === 'map' && 'マップ・ランニング'}
              {activeTab === 'exercise' && '運動証明'}
              {activeTab === 'meal' && '食事解析'}
              {activeTab === 'friends' && 'フレンド'}
              {activeTab === 'team' && '所属チーム'}
              {activeTab === 'ranking' && 'ランキング'}
              {activeTab === 'uniform' && 'ユニフォーム編集'}
            </h2>
            <div style={{ width: '28px', height: '3px', background: 'linear-gradient(90deg, #00ff88, #00d4ff)', margin: '0.2rem auto 0', borderRadius: '2px' }}></div>
          </div>
        )}

          <div className="pp-content-card">
            
            {/* Home Tab */}
            {activeTab === 'home' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                <HomeHubSection
                  onOpenTerritoryProfile={()=>setShowTerritoryProfile(true)}
                  currentUser={currentUser}
                  courseFrame={!!courseEquipment?.equipped.frame_id}
                  courseTitle={courseEquipment?.equipped.title_id?'いつもの道のランナー':null}
                  chestTitle={chestTitle}
                  todayMission={todayMission}
                  onNavigateTab={setActiveTab}
                  activityMode={activityMode}
                  onActivityModeChange={(mode) => {
                    setActivityMode(mode);
                    localStorage.setItem(`physiproof_run_activity_mode_${currentUser.uid}`, mode);
                  }}
                  isTracking={isTracking}
                  stepSummary={motion.state?.summary}
                  nativeStepsAvailable={motion.available}
                  isMissionClaiming={isClaimingMission}
                  onStartQuickRun={async () => {
                    const sessionId = await startOnlineRun();
                    if (!sessionId) return;
                    setActiveTab('map');
                    setIsTracking(true);
                    setRoute([]);
                    setTrackingStartTime(Date.now());
                    setCurrentDistance(0);
                    setElapsedTime(0);
                    setCurrentSpeed(0);
                    const uid = currentUser.uid;
                    localStorage.setItem(`physiproof_run_is_tracking_${uid}`, 'true');
                    localStorage.setItem(`physiproof_run_route_${uid}`, JSON.stringify([]));
                    localStorage.setItem(`physiproof_run_start_time_${uid}`, String(Date.now()));
                    localStorage.setItem(`physiproof_run_distance_${uid}`, '0');
                  }}
                  caloriesBurnedToday={caloriesBurnedToday}
                  caloriesConsumedToday={caloriesConsumedToday}
                  onClaimMission={claimTodayMission}
                  onManageTeam={() => setShowTeamModal(true)}
                  showMealMenu={showMealMenu}
                  activeUniform={activeUniform}
                />
                <details className="pp-disclosure" open={courseDraft?true:undefined}><summary><AppIcon name="run"/> コース・周回と報酬</summary><RunningCoursesPanel courses={courses} selected={selectedCourse} onSelect={setSelectedCourse} tracking={isTracking} draft={courseDraft} onDraftSaved={()=>setCourseDraft(null)} onReload={()=>void reloadCourses()} userId={currentUser.uid} avatar={getUserAvatarSrc(currentUser.avatar_id,currentUser.avatar_image)} onEquipment={setCourseEquipment} onUniformApplied={()=>void reloadUniforms()} error={courseError}/></details>
                <details className="pp-disclosure"><summary><AppIcon name="award"/> 獲得した称号・装飾</summary><ChestTitlesSection key={currentUser.uid} onEquip={setChestTitle} /></details>

                <details className="pp-disclosure"><summary><AppIcon name="activity"/> ゲームステータス</summary><RPGStatsSection
                  currentUser={currentUser}
                  onReloadProfile={fetchUserProfile}
                  triggerAchievementUnlock={triggerAchievementUnlock}
                /></details>
              </div>
            )}

            <div hidden={activeTab !== 'uniform'}>
              <UniformSection state={uniformState} error={uniformError} onReload={reloadUniforms} active={activeTab === 'uniform'}
                onChange={update => setUniformState(current => current ? update(current) : current)} />
            </div>

            {/* Map Tab */}
            {(activeTab === 'map' || !!runningSessionId) && <div hidden={activeTab !== 'map'}>
              <MapView
                activeUniform={activeUniform}
                proposalModel={routeProposal}
                currentUser={currentUser}
                activityMode={activityMode}
                setActivityMode={(mode) => {
                  setActivityMode(mode);
                  localStorage.setItem(`physiproof_run_activity_mode_${currentUser.uid}`, mode);
                }}
                runningSessionId={runningSessionId}
                routeBreaks={routeBreaks}
                runPaused={runPaused}
                runningBattleId={runningBattleId}
                runningChest={runningChest}
                startOnlineRun={startOnlineRun}
                finishMotionTelemetry={motion.finish}
                courses={courses} selectedCourse={selectedCourse} onSelectCourse={setSelectedCourse} courseDraft={courseDraft}
                onCompletedCourseRoute={(sessionId,completedRoute)=>{if(!runningCourseId)setCourseDraft({sessionId,route:completedRoute});void reloadCourses();}}
                onOpenCourses={()=>setActiveTab('home')}
                stepSummary={motion.state?.summary}
                nativeStepsAvailable={motion.available}
                nativeRunActive={motion.nativeActive}
                onClearRunningSession={clearRunSession}
                onRunSaved={fetchUserProfile}
                isTracking={isTracking}
                setIsTracking={setIsTracking}
                route={route}
                setRoute={setRoute}
                currentDistance={currentDistance}
                setCurrentDistance={setCurrentDistance}
                trackingStartTime={trackingStartTime}
                setTrackingStartTime={setTrackingStartTime}
                elapsedTime={elapsedTime}
                setElapsedTime={setElapsedTime}
                currentPos={currentPos}
                setCurrentPos={setCurrentPos}
                currentSpeed={currentSpeed}
                setCurrentSpeed={setCurrentSpeed}
                heading={heading}
                setHeading={setHeading}
                triggerAchievementUnlock={triggerAchievementUnlock}
              />
            </div>}

            {/* Other Tabs */}
            {activeTab === 'exercise' && (
              <ExerciseSection 
                uid={currentUser.uid} 
                onActionComplete={() => {
                  fetchTodayMission();
                  fetchDailyCalorieBalances();
                }} 
                triggerAchievementUnlock={triggerAchievementUnlock} 
              />
            )}
            
            
            {activeTab === 'meal' && (
              <MealAnalysisSection 
                onActionComplete={() => {
                  fetchTodayMission();
                  fetchDailyCalorieBalances();
                }} 
                triggerAchievementUnlock={triggerAchievementUnlock} 
              />
            )}
            
            {activeTab === 'friends' && (
              <FriendSection currentUserId={currentUser?.uid} />
            )}

            {activeTab === 'team' && currentUser && (
              <TeamSection currentUser={currentUser} onRefreshUser={fetchUserProfile} requestedBattleId={requestedBattleId} />
            )}

            {activeTab === 'ranking' && (
              <RankingView 
                ranking={ranking} 
                period={rankingPeriod} 
                setPeriod={setRankingPeriod} 
                duration={rankingDuration} 
                setDuration={setRankingDuration} 
                type={rankingType}
                setType={setRankingType}
                teamSearch={rankingTeamSearch}
                setTeamSearch={setRankingTeamSearch}
                playerSearch={rankingPlayerSearch}
                setPlayerSearch={setRankingPlayerSearch}
                friendsOnly={rankingFriendsOnly}
                setFriendsOnly={setRankingFriendsOnly}
              />
            )}

          </div>
      </main>

      {/* --- Bottom Navigation (Mobile) --- */}
      <DashboardNavigation active={activeTab} onChange={setActiveTab} visibility={menuVisibility} tracking={isTracking}/>

      <TerritoryPrivacySettings key={currentUser.uid} open={showTerritoryPrivacy} onClose={()=>setShowTerritoryPrivacy(false)}/>
      {showProfileModal && (
        <ProfileModal
          notificationSettings={<NativeNotificationSettings notifications={nativeNotifications} />}
          currentUser={currentUser}
          onClose={() => setShowProfileModal(false)}
          onSave={handleSaveProfile}
          onVitalsSaved={handleVitalsSaved}
          onTerritoryPrivacy={()=>{setShowProfileModal(false);setShowTerritoryPrivacy(true);}}
          onViewTerritories={() => { setShowProfileModal(false); setShowTerritoryProfile(true); }}
        />
      )}
      {showTerritoryProfile && currentUser && <ProfileTerritoryMap ownerId={currentUser.uid} isOwn onClose={() => setShowTerritoryProfile(false)} />}

      {showTeamModal && currentUser && (
        <TeamModal
          currentUser={currentUser}
          onClose={() => setShowTeamModal(false)}
          onRefreshUser={fetchUserProfile}
        />
      )}

      {/* Achievement popups */}
      <div className="achievement-toast-container">
        {activeAchievementToasts.map((toast) => (
          <div 
            key={toast.uniqueId} 
            className={`achievement-toast ${toast.visible ? 'show' : 'hide'}`}
          >
            <div className="achievement-toast-icon-wrapper">
              <LegacyIcon glyph={toast.icon} size={28} />
            </div>
            <div className="achievement-toast-content">
              <span className="achievement-toast-badge">ACHIEVEMENT UNLOCKED</span>
              <h4 className="achievement-toast-title">{toast.title}</h4>
              <p className="achievement-toast-desc">{toast.description}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default Dashboard;
import FoopeWordmark from '../components/FoopeWordmark';
