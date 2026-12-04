/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  BookOpen,
  Camera,
  CloudCheck,
  Compass,
  LogIn,
  LogOut,
  MessageCircleHeart,
  MessageSquarePlus,
  Smile,
  Sparkles,
  Trash2,
  Youtube,
  Zap,
} from 'lucide-react';
import { motion, MotionConfig } from 'motion/react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  type Timestamp,
} from 'firebase/firestore';
import encyclopediaImg from './assets/images/cute_mint_encyclopedia_1796265887033.jpg';
import curiousExplorerImg from './assets/images/curious_explorer_glasses_1796289767147.jpg';
import {
  ADMIN_EMAIL,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';

interface StrengthItem {
  number: string;
  title: string;
  description: string;
  icon: typeof Zap;
  cardBg: string;
  badgeBg: string;
  hoverRotate: number;
}

type AlignOption = 'left' | 'center' | 'right';

interface ButtonPosition {
  align: AlignOption;
  x: number;
  y: number;
}

interface GuestbookEntry {
  id: string;
  name: string;
  message: string;
  authorUid: string;
  createdAt: string;
}

const STRENGTHS: StrengthItem[] = [
  {
    number: '01',
    title: '새로운 것에 가장 먼저 뛰어드는 얼리어답터 정신',
    description: '트렌드와 신기술을 누구보다 빠르게 경험합니다.',
    icon: Sparkles,
    cardBg: 'bg-[#fff7cc]',
    badgeBg: 'bg-[#ffe135]',
    hoverRotate: -1.5,
  },
  {
    number: '02',
    title: '지치지 않는 무한 동력 에너자이저',
    description: '어떤 일에도 긍정적인 텐션으로 끝까지 에너지를 불어넣습니다.',
    icon: Zap,
    cardBg: 'bg-[#dcf4ff]',
    badgeBg: 'bg-[#4cc9ff]',
    hoverRotate: 1.5,
  },
  {
    number: '03',
    title: '어색함을 1초 만에 녹이는 소통 능력',
    description: '누구와도 금방 친해지고 유쾌한 대화를 이끌어냅니다.',
    icon: MessageCircleHeart,
    cardBg: 'bg-[#ffe4e8]',
    badgeBg: 'bg-[#ff6b81]',
    hoverRotate: -1.5,
  },
];

const WALL_NOTE_BG = [
  'bg-[#fff7cc]',
  'bg-[#dcf4ff]',
  'bg-[#ffe4e8]',
  'bg-[#e2fbf2]',
];

const BOUNCY_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 14,
  mass: 0.85,
};

const ENTRANCE_SPRING = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 17,
};

const BUDDY_COUPLE_YOUTUBE_URL = 'https://www.youtube.com/@%EB%B2%84%EB%94%94%EB%B6%80%EB%B6%80';
const YT_POS_STORAGE_KEY = 'buddy_youtube_button_position_v1';
const PHOTO_STORAGE_KEY = 'buddy_profile_photo_v1';
const MAX_PHOTO_DIMENSION = 480;
const MAX_DATA_URL_LENGTH = 230000;

function getInitialPhotoUrl(): string | null {
  try {
    const saved = window.localStorage.getItem(PHOTO_STORAGE_KEY);
    if (saved && saved.startsWith('data:image/')) {
      return saved;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function getInitialButtonPosition(): ButtonPosition {
  const defaultPos: ButtonPosition = { align: 'left', x: 0, y: 0 };
  try {
    const saved = window.localStorage.getItem(YT_POS_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<ButtonPosition>;
      return {
        align:
          parsed.align === 'center' || parsed.align === 'right' ? parsed.align : 'left',
        x: typeof parsed.x === 'number' && Number.isFinite(parsed.x) ? parsed.x : 0,
        y: typeof parsed.y === 'number' && Number.isFinite(parsed.y) ? parsed.y : 0,
      };
    }
  } catch {
    return defaultPos;
  }
  return defaultPos;
}

function formatKoreanDate(isoString: string): string {
  if (!isoString) {
    return '';
  }
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) {
      return '';
    }
    return new Intl.DateTimeFormat('ko-KR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  } catch {
    return '';
  }
}

function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const scale = Math.min(
          1,
          MAX_PHOTO_DIMENSION / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
        );
        const width = Math.max(1, Math.round(img.naturalWidth * scale));
        const height = Math.max(1, Math.round(img.naturalHeight * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const qualities = [0.84, 0.72, 0.58, 0.45];
        let result = canvas.toDataURL('image/jpeg', qualities[0]);
        for (let i = 1; i < qualities.length && result.length > MAX_DATA_URL_LENGTH; i++) {
          result = canvas.toDataURL('image/jpeg', qualities[i]);
        }
        resolve(result);
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('이미지를 읽을 수 없습니다.'));
    };

    img.src = objectUrl;
  });
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [photoUrl, setPhotoUrl] = useState<string | null>(getInitialPhotoUrl);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [needsCloudSync, setNeedsCloudSync] = useState(false);
  const [isSavingPhoto, setIsSavingPhoto] = useState(false);
  const [isDraggingPhoto, setIsDraggingPhoto] = useState(false);
  const [illustrationFailed, setIllustrationFailed] = useState(false);
  const [explorerFailed, setExplorerFailed] = useState(false);

  const [ytPos, setYtPos] = useState<ButtonPosition>(getInitialButtonPosition);
  const [isDraggingYtButton, setIsDraggingYtButton] = useState(false);

  const [guestbook, setGuestbook] = useState<GuestbookEntry[]>([]);
  const [visitorName, setVisitorName] = useState('');
  const [visitorMessage, setVisitorMessage] = useState('');
  const [isSubmittingWall, setIsSubmittingWall] = useState(false);
  const [wallError, setWallError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const ytPosRef = useRef<ButtonPosition>(ytPos);
  const photoUrlRef = useRef<string | null>(photoUrl);
  const isDraggingYtRef = useRef(false);

  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    didDrag: boolean;
  }>({
    active: false,
    pointerId: null,
    startClientX: 0,
    startClientY: 0,
    originX: 0,
    originY: 0,
    didDrag: false,
  });

  const isAdminUser = Boolean(user?.emailVerified && user.email === ADMIN_EMAIL);

  useEffect(() => {
    ytPosRef.current = ytPos;
  }, [ytPos]);

  useEffect(() => {
    photoUrlRef.current = photoUrl;
  }, [photoUrl]);

  useEffect(() => {
    isDraggingYtRef.current = isDraggingYtButton;
  }, [isDraggingYtButton]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const saveProfileToFirestore = useCallback(
    async (nextPhotoUrl: string | null, nextYtPos: ButtonPosition) => {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.emailVerified || currentUser.email !== ADMIN_EMAIL) {
        setNeedsCloudSync(true);
        return false;
      }

      setIsSavingPhoto(true);
      try {
        await setDoc(doc(db, 'profile', 'main'), {
          photoDataUrl: nextPhotoUrl ?? '',
          ytAlign: nextYtPos.align,
          ytX: nextYtPos.x,
          ytY: nextYtPos.y,
          updatedAt: serverTimestamp(),
        });
        setNeedsCloudSync(false);
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'profile/main');
      } finally {
        setIsSavingPhoto(false);
      }
    },
    []
  );

  // Sync pending local photo automatically when admin signs in
  useEffect(() => {
    if (isAdminUser && needsCloudSync) {
      void saveProfileToFirestore(photoUrlRef.current, ytPosRef.current);
    }
  }, [isAdminUser, needsCloudSync, saveProfileToFirestore]);

  // Listen to Firestore profile/main document
  useEffect(() => {
    if (!authReady) {
      return;
    }

    const profileRef = doc(db, 'profile', 'main');
    const unsubscribe = onSnapshot(
      profileRef,
      (snapshot) => {
        if (!snapshot.exists()) {
          return;
        }
        const data = snapshot.data() as {
          photoDataUrl?: string;
          ytAlign?: AlignOption;
          ytX?: number;
          ytY?: number;
        };

        if (typeof data.photoDataUrl === 'string') {
          if (data.photoDataUrl.startsWith('data:image/')) {
            setPhotoUrl(data.photoDataUrl);
            setNeedsCloudSync(false);
            try {
              window.localStorage.setItem(PHOTO_STORAGE_KEY, data.photoDataUrl);
            } catch {
              // Ignore quota errors
            }
          } else if (data.photoDataUrl === '' && !needsCloudSync) {
            setPhotoUrl(null);
            try {
              window.localStorage.removeItem(PHOTO_STORAGE_KEY);
            } catch {
              // Ignore storage errors
            }
          }
        }

        if (!isDraggingYtRef.current) {
          const nextPos: ButtonPosition = {
            align:
              data.ytAlign === 'center' || data.ytAlign === 'right'
                ? data.ytAlign
                : 'left',
            x: typeof data.ytX === 'number' && Number.isFinite(data.ytX) ? data.ytX : 0,
            y: typeof data.ytY === 'number' && Number.isFinite(data.ytY) ? data.ytY : 0,
          };
          setYtPos(nextPos);
          try {
            window.localStorage.setItem(YT_POS_STORAGE_KEY, JSON.stringify(nextPos));
          } catch {
            // Ignore storage errors
          }
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'profile/main');
      }
    );

    return () => unsubscribe();
  }, [authReady, needsCloudSync]);

  // Listen to Firestore guestbook collection
  useEffect(() => {
    if (!authReady) {
      return;
    }

    const guestbookQuery = query(
      collection(db, 'guestbook'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );

    const unsubscribe = onSnapshot(
      guestbookQuery,
      (snapshot) => {
        const items: GuestbookEntry[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data() as {
            name?: string;
            message?: string;
            authorUid?: string;
            createdAt?: Timestamp | null;
          };
          return {
            id: docSnap.id,
            name: typeof data.name === 'string' ? data.name : '지나가던 손님',
            message: typeof data.message === 'string' ? data.message : '',
            authorUid: typeof data.authorUid === 'string' ? data.authorUid : '',
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : '',
          };
        });
        setGuestbook(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'guestbook');
      }
    );

    return () => unsubscribe();
  }, [authReady]);

  useEffect(() => {
    try {
      window.localStorage.setItem(YT_POS_STORAGE_KEY, JSON.stringify(ytPos));
    } catch {
      // Ignore storage quota errors
    }
  }, [ytPos]);

  const handleGoogleSignIn = async (): Promise<User | null> => {
    setIsLoggingIn(true);
    setAuthMessage(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user.email !== ADMIN_EMAIL) {
        setAuthMessage('로그인되었어요! (사진 변경은 페이지 주인 계정에서만 저장됩니다)');
      }
      return result.user;
    } catch {
      setAuthMessage('Google 로그인이 취소되었거나 완료되지 않았습니다.');
      return null;
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setAuthMessage(null);
    await signOut(auth);
  };

  const loadImageFile = async (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) {
      return;
    }
    setPhotoError(null);
    try {
      const compressedDataUrl = await compressImageFile(file);
      if (compressedDataUrl.length > 250000) {
        setPhotoError('이미지 용량이 너무 큽니다. 더 작은 사진으로 선택해 주세요.');
        return;
      }
      setPhotoUrl(compressedDataUrl);
      try {
        window.localStorage.setItem(PHOTO_STORAGE_KEY, compressedDataUrl);
      } catch {
        // Ignore quota errors
      }
      await saveProfileToFirestore(compressedDataUrl, ytPosRef.current);
    } catch (error) {
      if (error instanceof Error && error.message.includes('authInfo')) {
        throw error;
      }
      setPhotoError('사진을 불러오는 중 문제가 발생했습니다. 다른 이미지로 다시 시도해 주세요.');
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    void loadImageFile(file);
    event.target.value = '';
  };

  const handleOpenPicker = () => {
    fileInputRef.current?.click();
  };

  const handleRemovePhoto = () => {
    setPhotoUrl(null);
    setPhotoError(null);
    try {
      window.localStorage.removeItem(PHOTO_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    void saveProfileToFirestore(null, ytPosRef.current);
  };

  const handlePhotoDragOver = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setIsDraggingPhoto(true);
  };

  const handlePhotoDragLeave = () => {
    setIsDraggingPhoto(false);
  };

  const handlePhotoDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setIsDraggingPhoto(false);
    const file = event.dataTransfer.files?.[0];
    void loadImageFile(file);
  };

  useEffect(() => {
    const handleWindowPointerMove = (event: PointerEvent) => {
      const state = dragStateRef.current;
      if (!state.active || state.pointerId !== event.pointerId) {
        return;
      }
      const dx = event.clientX - state.startClientX;
      const dy = event.clientY - state.startClientY;
      if (!state.didDrag && Math.hypot(dx, dy) > 6) {
        state.didDrag = true;
        setIsDraggingYtButton(true);
      }
      if (state.didDrag) {
        const nextX = Math.max(-420, Math.min(420, Math.round(state.originX + dx)));
        const nextY = Math.max(-240, Math.min(240, Math.round(state.originY + dy)));
        setYtPos((prev) => ({ ...prev, x: nextX, y: nextY }));
      }
    };

    const handleWindowPointerEnd = (event: PointerEvent) => {
      const state = dragStateRef.current;
      if (!state.active || state.pointerId !== event.pointerId) {
        return;
      }
      state.active = false;
      state.pointerId = null;
      setIsDraggingYtButton(false);
      if (state.didDrag) {
        void saveProfileToFirestore(photoUrlRef.current, ytPosRef.current);
        window.setTimeout(() => {
          dragStateRef.current.didDrag = false;
        }, 80);
      }
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowPointerEnd);
    window.addEventListener('pointercancel', handleWindowPointerEnd);

    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerEnd);
      window.removeEventListener('pointercancel', handleWindowPointerEnd);
    };
  }, [saveProfileToFirestore]);

  const handleYtPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }
    dragStateRef.current = {
      active: true,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      originX: ytPos.x,
      originY: ytPos.y,
      didDrag: false,
    };
  };

  const handleYtLinkClick = (event: ReactMouseEvent<HTMLAnchorElement>) => {
    if (dragStateRef.current.didDrag) {
      event.preventDefault();
      dragStateRef.current.didDrag = false;
    }
  };

  const handleSubmitGuestbook = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedMessage = visitorMessage.trim();
    if (!trimmedMessage) {
      setWallError('한 줄 방명록 내용을 입력해 주세요.');
      return;
    }
    if (trimmedMessage.length > 120) {
      setWallError('방명록은 120자 이내로 작성해 주세요.');
      return;
    }

    setWallError(null);
    let activeUser = auth.currentUser;
    if (!activeUser) {
      activeUser = await handleGoogleSignIn();
      if (!activeUser) {
        setWallError('방명록을 남기려면 Google 로그인이 필요합니다.');
        return;
      }
    }

    if (!activeUser.emailVerified) {
      setWallError('이메일 인증이 완료된 Google 계정으로 로그인해 주세요.');
      return;
    }

    setIsSubmittingWall(true);
    const fallbackName = activeUser.displayName?.trim() || '지나가던 손님';
    const safeName = (visitorName.trim() || fallbackName).slice(0, 16);

    try {
      await addDoc(collection(db, 'guestbook'), {
        name: safeName,
        message: trimmedMessage,
        authorUid: activeUser.uid,
        createdAt: serverTimestamp(),
      });
      setVisitorMessage('');
      setVisitorName('');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'guestbook');
    } finally {
      setIsSubmittingWall(false);
    }
  };

  const handleDeleteGuestbookEntry = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'guestbook', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `guestbook/${id}`);
    }
  };

  const alignmentRowClass =
    ytPos.align === 'center'
      ? 'justify-center'
      : ytPos.align === 'right'
        ? 'justify-center md:justify-end'
        : 'justify-center md:justify-start';

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#e2fbf2] text-black selection:bg-[#ffe135] selection:text-black">
        <main className="mx-auto flex w-full max-w-[1120px] flex-col gap-12 px-6 py-12 sm:px-10 sm:py-16 lg:gap-14 lg:py-20">
          {/* 맨 위: 동그란 사진 넣기 자리 + 이름(별명) + 귀여운 백과사전 이미지 + 한마디 + 유튜브 버튼 */}
          <motion.header
            initial={{ y: 18, scale: 0.97 }}
            animate={{ y: 0, scale: 1 }}
            transition={ENTRANCE_SPRING}
            className="flex flex-col items-center gap-8 rounded-[2.25rem] border-[3px] border-black bg-white px-6 py-10 text-center shadow-[8px_8px_0px_0px_#000000] sm:px-12 sm:py-14 md:flex-row md:items-center md:gap-12 md:text-left"
          >
            {/* 사진 자리: 통통 튀는 동그란 프레임 */}
            <div className="flex shrink-0 flex-col items-center gap-3.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="sr-only"
                aria-label="프로필 사진 파일 선택"
              />

              <motion.button
                type="button"
                onClick={handleOpenPicker}
                onDragOver={handlePhotoDragOver}
                onDragLeave={handlePhotoDragLeave}
                onDrop={handlePhotoDrop}
                whileHover={{ scale: 1.05, rotate: -2 }}
                whileTap={{ scale: 0.94, rotate: 1 }}
                transition={BOUNCY_SPRING}
                aria-label={photoUrl ? '다른 사진으로 바꾸기' : '사진 넣기'}
                className={`group relative flex h-44 w-44 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-full border-[3px] border-black shadow-[6px_6px_0px_0px_#000000] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-black sm:h-52 sm:w-52 ${
                  photoUrl
                    ? 'bg-white'
                    : isDraggingPhoto
                      ? 'bg-[#ffe135]'
                      : 'bg-[#7ef3d0] hover:bg-[#5eead4]'
                }`}
              >
                {photoUrl ? (
                  <>
                    <img
                      src={photoUrl}
                      alt="내 프로필 사진"
                      onError={() => setPhotoUrl(null)}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-base font-bold text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">
                      사진 바꾸기
                    </span>
                  </>
                ) : (
                  <div className="flex flex-col items-center gap-2 px-4">
                    <span
                      className="flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-black bg-[#ffe135] text-black shadow-[3px_3px_0px_0px_#000000]"
                      aria-hidden="true"
                    >
                      <Camera className="h-6 w-6" strokeWidth={2.5} />
                    </span>
                    <span className="mt-1 text-lg font-extrabold tracking-tight text-black">
                      사진 넣기
                    </span>
                    <span className="text-sm font-bold text-neutral-900">
                      눌러서 사진 선택
                    </span>
                  </div>
                )}
              </motion.button>

              {photoUrl && (
                <div className="flex items-center gap-2.5">
                  <motion.button
                    type="button"
                    onClick={handleOpenPicker}
                    whileHover={{ y: -3, scale: 1.03 }}
                    whileTap={{ scale: 0.94 }}
                    transition={BOUNCY_SPRING}
                    className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-2xl border-2 border-black bg-[#ffe135] px-4 py-2 text-sm font-extrabold whitespace-nowrap shrink-0 text-black shadow-[3px_3px_0px_0px_#000000] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
                  >
                    사진 바꾸기
                  </motion.button>
                  <motion.button
                    type="button"
                    onClick={handleRemovePhoto}
                    whileHover={{ y: -3, scale: 1.03 }}
                    whileTap={{ scale: 0.94 }}
                    transition={BOUNCY_SPRING}
                    className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-2xl border-2 border-black bg-white px-4 py-2 text-sm font-extrabold whitespace-nowrap shrink-0 text-black shadow-[3px_3px_0px_0px_#000000] hover:bg-[#ffe4e8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
                    <span>지우기</span>
                  </motion.button>
                </div>
              )}

              {/* 사진 영구 저장 상태 및 계정 연결 */}
              {!user ? (
                <motion.button
                  type="button"
                  disabled={isLoggingIn}
                  onClick={() => void handleGoogleSignIn()}
                  whileHover={{ y: -2, scale: 1.02 }}
                  whileTap={{ scale: 0.95 }}
                  transition={BOUNCY_SPRING}
                  className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-2xl border-2 border-black bg-[#e2fbf2] px-4 py-2 text-sm font-extrabold whitespace-nowrap shrink-0 text-black shadow-[3px_3px_0px_0px_#000000] hover:bg-[#b8f7e4] disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
                >
                  <LogIn className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
                  <span>
                    {needsCloudSync
                      ? '로그인해서 사진 저장'
                      : isLoggingIn
                        ? '로그인 중...'
                        : 'Google 로그인'}
                  </span>
                </motion.button>
              ) : (
                <div className="flex flex-col items-center gap-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-neutral-700">
                    {isAdminUser && (
                      <span className="inline-flex items-center gap-1 text-teal-800">
                        <CloudCheck className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
                        <span>{isSavingPhoto ? '저장 중...' : '영구 저장 연결됨'}</span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleGoogleSignOut()}
                      className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-xl border-2 border-black bg-white px-2.5 py-1 text-xs font-extrabold whitespace-nowrap shrink-0 text-black hover:bg-[#ffe4e8]"
                    >
                      <LogOut className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden="true" />
                      <span>로그아웃</span>
                    </button>
                  </div>
                </div>
              )}

              {needsCloudSync && !isAdminUser && (
                <p className="max-w-52 text-center text-xs font-bold leading-snug text-teal-800">
                  다시 로그인해도 사진이 유지되려면 주인 계정으로 Google 로그인해 주세요.
                </p>
              )}

              {authMessage && (
                <p className="max-w-52 text-center text-xs font-bold leading-snug text-neutral-700">
                  {authMessage}
                </p>
              )}

              {photoError && (
                <p role="alert" className="max-w-48 text-center text-xs font-bold text-rose-700">
                  {photoError}
                </p>
              )}
            </div>

            {/* 이름(별명) + 귀여운 백과사전 이미지 + 한마디 + 유튜브 버튼 */}
            <div className="flex flex-1 flex-col gap-5">
              <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:justify-between md:justify-start md:gap-7">
                <div className="flex flex-col gap-2">
                  <p className="text-lg font-extrabold tracking-tight text-teal-800 sm:text-xl">
                    조금 엉성하지만 매력적인
                  </p>
                  <h1 className="text-4xl font-black tracking-tight text-black text-balance sm:text-5xl lg:text-[3.4rem] lg:leading-[1.12]">
                    구멍난 백과사전
                  </h1>
                </div>

                {/* 백과사전 옆 귀여운 일러스트 이미지 */}
                <motion.div
                  whileHover={{ rotate: 6, scale: 1.08, y: -4 }}
                  transition={BOUNCY_SPRING}
                  className="h-24 w-24 shrink-0 overflow-hidden rounded-3xl border-[3px] border-black bg-[#b8f7e4] shadow-[5px_5px_0px_0px_#000000] sm:h-28 sm:w-28"
                >
                  {illustrationFailed ? (
                    <div
                      className="flex h-full w-full flex-col items-center justify-center gap-1 bg-[#7ef3d0] text-black"
                      aria-label="민트색 백과사전 아이콘"
                    >
                      <BookOpen className="h-9 w-9" strokeWidth={2.2} />
                      <span className="text-xs font-extrabold">백과사전</span>
                    </div>
                  ) : (
                    <img
                      src={encyclopediaImg}
                      alt="돋보기와 귀여운 책갈피가 꽂힌 민트색 구멍난 백과사전 일러스트"
                      referrerPolicy="no-referrer"
                      onError={() => setIllustrationFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  )}
                </motion.div>
              </div>

              <div className="mx-auto h-[3px] w-24 rounded-full bg-black md:mx-0" aria-hidden="true" />

              <p className="max-w-2xl text-xl leading-[1.8] font-extrabold text-black text-pretty sm:text-2xl sm:leading-[1.75]">
                <mark className="rounded-xl bg-[#7ef3d0] px-2.5 py-0.5 text-black [box-decoration-break:clone]">
                  “빈칸이 있어서 더 재미있는 사람! 저와 함께 유쾌한 에너지를 나눠요.”
                </mark>
              </p>

              {/* 한 줄 자기소개 밑: 버디부부 유튜브 연결 버튼 */}
              <div className="flex flex-col gap-3 pt-1">
                <div className={`flex flex-wrap items-center gap-3 ${alignmentRowClass}`}>
                  <div
                    onPointerDown={handleYtPointerDown}
                    style={{
                      transform: `translate3d(${ytPos.x}px, ${ytPos.y}px, 0)`,
                      touchAction: 'none',
                    }}
                    className={`relative z-20 inline-flex ${
                      isDraggingYtButton ? 'cursor-grabbing' : ''
                    }`}
                  >
                    <motion.a
                      href={BUDDY_COUPLE_YOUTUBE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      draggable={false}
                      onClick={handleYtLinkClick}
                      whileHover={isDraggingYtButton ? undefined : { y: -4, scale: 1.04, rotate: -1 }}
                      whileTap={isDraggingYtButton ? undefined : { scale: 0.94 }}
                      transition={BOUNCY_SPRING}
                      className="inline-flex min-h-12 cursor-pointer items-center gap-2.5 rounded-2xl border-[3px] border-black bg-[#dc2626] px-6 py-2.5 text-lg font-black whitespace-nowrap shrink-0 text-white shadow-[5px_5px_0px_0px_#000000] select-none focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-black"
                    >
                      <Youtube className="h-6 w-6" strokeWidth={2.4} aria-hidden="true" />
                      <span>버디부부 유튜브</span>
                    </motion.a>
                  </div>
                </div>
              </div>
            </div>
          </motion.header>

          {/* 가운데: 잘하는 일 3가지 카드 (밝은 원색 + 크게 둥근 모서리 + 통통 튀는 모션) */}
          <section aria-labelledby="strengths-heading" className="flex flex-col gap-6">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
              <h2
                id="strengths-heading"
                className="text-3xl font-black tracking-tight text-black sm:text-4xl"
              >
                잘하는 일 3가지
              </h2>
              <p className="text-base font-bold text-neutral-800 sm:text-lg">
                호기심과 반전 매력이 빛나는 순간들
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {STRENGTHS.map((item, index) => {
                const Icon = item.icon;
                return (
                  <motion.article
                    key={item.number}
                    initial={{ y: 24, scale: 0.95 }}
                    animate={{ y: 0, scale: 1 }}
                    transition={{
                      ...ENTRANCE_SPRING,
                      delay: 0.06 * index,
                    }}
                    whileHover={{
                      y: -8,
                      scale: 1.02,
                      rotate: item.hoverRotate,
                      transition: BOUNCY_SPRING,
                    }}
                    className={`flex flex-col justify-between gap-6 rounded-[2rem] border-[3px] border-black p-7 shadow-[6px_6px_0px_0px_#000000] sm:p-8 ${item.cardBg}`}
                  >
                    <div className="flex flex-col gap-5">
                      <div className="flex items-center justify-between">
                        <span
                          className={`inline-flex h-12 min-w-13 items-center justify-center rounded-2xl border-2 border-black px-3 text-xl font-black tabular-nums text-black shadow-[3px_3px_0px_0px_#000000] ${item.badgeBg}`}
                        >
                          {item.number}
                        </span>
                        <span
                          className="flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-black bg-white text-black shadow-[3px_3px_0px_0px_#000000]"
                          aria-hidden="true"
                        >
                          <Icon className="h-6 w-6" strokeWidth={2.5} />
                        </span>
                      </div>

                      <h3 className="text-xl leading-snug font-extrabold tracking-tight text-black sm:text-2xl">
                        {item.title}
                      </h3>
                    </div>

                    <p className="text-lg leading-relaxed font-semibold text-neutral-900">
                      {item.description}
                    </p>
                  </motion.article>
                );
              })}
            </div>
          </section>

          {/* 아래: 하고 싶은 일 */}
          <motion.section
            aria-labelledby="goal-heading"
            initial={{ y: 24, scale: 0.97 }}
            animate={{ y: 0, scale: 1 }}
            transition={{ ...ENTRANCE_SPRING, delay: 0.18 }}
            whileHover={{ y: -5, scale: 1.01, transition: BOUNCY_SPRING }}
            className="rounded-[2.25rem] border-[3px] border-black bg-[#7ef3d0] px-7 py-10 shadow-[8px_8px_0px_0px_#000000] sm:px-12 sm:py-12"
          >
            <div className="flex flex-col items-center gap-6 md:flex-row md:items-center md:gap-8">
              <div className="flex shrink-0 items-center gap-4 md:w-56">
                <motion.span
                  whileHover={{ rotate: 18, scale: 1.1 }}
                  transition={BOUNCY_SPRING}
                  className="flex h-14 w-14 items-center justify-center rounded-2xl border-[3px] border-black bg-[#ffe135] text-black shadow-[4px_4px_0px_0px_#000000]"
                  aria-hidden="true"
                >
                  <Compass className="h-7 w-7" strokeWidth={2.5} />
                </motion.span>
                <h2
                  id="goal-heading"
                  className="text-2xl font-black tracking-tight text-black sm:text-3xl"
                >
                  하고 싶은 일
                </h2>
              </div>

              <div className="hidden h-16 w-[3px] rounded-full bg-black md:block" aria-hidden="true" />

              <p className="flex-1 text-center text-xl leading-relaxed font-extrabold text-black text-pretty sm:text-2xl md:text-left lg:text-[1.6rem]">
                세상의 모든 흥미로운 것들을 탐험하고, 나만의 시선과 코딩으로 재미있는 결과물 만들어내기
              </p>

              {/* 호기심 가득한 얼굴의 탐험가 캐릭터 */}
              <motion.div
                whileHover={{ rotate: -5, scale: 1.08, y: -4 }}
                transition={BOUNCY_SPRING}
                className="h-28 w-28 shrink-0 overflow-hidden rounded-3xl border-[3px] border-black bg-white shadow-[5px_5px_0px_0px_#000000] sm:h-32 sm:w-32"
              >
                {explorerFailed ? (
                  <div
                    className="flex h-full w-full flex-col items-center justify-center gap-1 bg-[#ffe135] text-black"
                    aria-label="호기심 가득한 탐험가 캐릭터"
                  >
                    <Smile className="h-10 w-10" strokeWidth={2.2} />
                    <span className="text-xs font-extrabold">호기심 탐험가</span>
                  </div>
                ) : (
                  <img
                    src={curiousExplorerImg}
                    alt="검정색 뿔테 안경과 민트색 비니, 노란 목도리를 쓰고 호기심 가득한 눈빛으로 탐험 노트를 들고 있는 캐릭터"
                    referrerPolicy="no-referrer"
                    onError={() => setExplorerFailed(true)}
                    className="h-full w-full object-cover"
                  />
                )}
              </motion.div>
            </div>
          </motion.section>

          {/* 하단 푸터: 벽돌 담장 배경의 방문자 한 줄 방명록 '담벼락' */}
          <motion.footer
            aria-labelledby="wall-heading"
            initial={{ y: 24, scale: 0.97 }}
            animate={{ y: 0, scale: 1 }}
            transition={{ ...ENTRANCE_SPRING, delay: 0.22 }}
            className="brick-wall-bg flex flex-col gap-6 rounded-[2.25rem] border-[3px] border-black px-6 py-9 shadow-[8px_8px_0px_0px_#000000] sm:px-11 sm:py-11"
          >
            <div className="flex flex-col gap-3 rounded-2xl border-[3px] border-black bg-white p-5 shadow-[5px_5px_0px_0px_#000000] sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <span
                  className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border-[3px] border-black bg-[#ffe135] text-black shadow-[4px_4px_0px_0px_#000000]"
                  aria-hidden="true"
                >
                  <MessageSquarePlus className="h-6 w-6" strokeWidth={2.5} />
                </span>
                <div className="flex flex-col gap-0.5">
                  <h2
                    id="wall-heading"
                    className="text-2xl font-black tracking-tight text-black sm:text-3xl"
                  >
                    담벼락
                  </h2>
                  <p className="text-base font-semibold text-neutral-700">
                    방문하신 기념으로 벽돌 담장에 따뜻한 한 줄 방명록을 남겨주세요.
                  </p>
                </div>
              </div>

              <p className="text-base font-extrabold tabular-nums text-teal-800">
                남겨진 글 {guestbook.length}개
              </p>
            </div>

            <form
              onSubmit={handleSubmitGuestbook}
              className="flex flex-col gap-3 sm:flex-row sm:items-stretch"
            >
              <label className="sr-only" htmlFor="guestbook-name">
                이름 또는 별명
              </label>
              <input
                id="guestbook-name"
                type="text"
                maxLength={16}
                value={visitorName}
                onChange={(e) => setVisitorName(e.target.value)}
                placeholder="이름 (선택)"
                className="min-h-12 rounded-2xl border-[3px] border-black bg-white px-4 py-3 text-base font-bold text-black shadow-[4px_4px_0px_0px_#000000] placeholder:text-neutral-500 focus:bg-[#f2fdf9] focus:outline-2 focus:outline-offset-2 focus:outline-black sm:w-44"
              />

              <label className="sr-only" htmlFor="guestbook-message">
                한 줄 방명록 내용
              </label>
              <input
                id="guestbook-message"
                type="text"
                maxLength={120}
                value={visitorMessage}
                onChange={(e) => {
                  setVisitorMessage(e.target.value);
                  if (wallError) {
                    setWallError(null);
                  }
                }}
                placeholder="여기에 한 줄 방명록을 남겨보세요!"
                className="min-h-12 flex-1 rounded-2xl border-[3px] border-black bg-white px-4 py-3 text-base font-bold text-black shadow-[4px_4px_0px_0px_#000000] placeholder:text-neutral-500 focus:bg-[#f2fdf9] focus:outline-2 focus:outline-offset-2 focus:outline-black"
              />

              <motion.button
                type="submit"
                disabled={isSubmittingWall || isLoggingIn}
                whileHover={{ y: -3, scale: 1.03 }}
                whileTap={{ scale: 0.94 }}
                transition={BOUNCY_SPRING}
                className="inline-flex min-h-12 cursor-pointer items-center justify-center rounded-2xl border-[3px] border-black bg-[#7ef3d0] px-7 py-3 text-lg font-black whitespace-nowrap shrink-0 text-black shadow-[4px_4px_0px_0px_#000000] hover:bg-[#5eead4] disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
              >
                {isSubmittingWall
                  ? '남기는 중...'
                  : user
                    ? '남기기'
                    : '로그인하고 남기기'}
              </motion.button>
            </form>

            {wallError && (
              <p
                role="alert"
                className="w-fit rounded-xl border-2 border-black bg-white px-3.5 py-2 text-sm font-bold text-rose-700 shadow-[3px_3px_0px_0px_#000000]"
              >
                {wallError}
              </p>
            )}

            {guestbook.length === 0 ? (
              <div className="rounded-2xl border-[3px] border-black bg-white/95 px-6 py-8 text-center shadow-[4px_4px_0px_0px_#000000]">
                <p className="text-lg font-bold text-neutral-800">
                  아직 담벼락에 남겨진 글이 없어요. 첫 번째 한 줄을 남겨보세요!
                </p>
              </div>
            ) : (
              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {guestbook.map((entry, idx) => {
                  const bgClass = WALL_NOTE_BG[idx % WALL_NOTE_BG.length];
                  const formattedDate = formatKoreanDate(entry.createdAt);
                  const canDelete = Boolean(
                    user && (user.uid === entry.authorUid || isAdminUser)
                  );
                  return (
                    <motion.li
                      key={entry.id}
                      initial={{ y: 10, scale: 0.96 }}
                      animate={{ y: 0, scale: 1 }}
                      transition={BOUNCY_SPRING}
                      whileHover={{ y: -3, rotate: idx % 2 === 0 ? -0.8 : 0.8 }}
                      className={`flex items-start justify-between gap-3 rounded-2xl border-2 border-black p-5 shadow-[4px_4px_0px_0px_#000000] ${bgClass}`}
                    >
                      <div className="flex min-w-0 flex-col gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-neutral-700">
                          <span className="font-extrabold text-black">{entry.name}</span>
                          {formattedDate && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{formattedDate}</span>
                            </>
                          )}
                        </div>
                        <p className="text-lg leading-snug font-bold text-black break-words">
                          {entry.message}
                        </p>
                      </div>

                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteGuestbookEntry(entry.id)}
                          aria-label={`${entry.name}님의 방명록 지우기`}
                          className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border-2 border-black bg-white text-black transition-colors hover:bg-[#ffe4e8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={2.4} aria-hidden="true" />
                        </button>
                      )}
                    </motion.li>
                  );
                })}
              </ul>
            )}
          </motion.footer>
        </main>
      </div>
    </MotionConfig>
  );
}
