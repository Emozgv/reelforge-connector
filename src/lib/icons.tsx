// Symbole von ReelForge: Phosphor (Wahl 04.12.2026, weg vom typischen KI-Look).
// Die Seiten benutzen weiter die gewohnten Namen; hier steht einmal, welches
// Phosphor-Symbol dahinter steckt. Neue Symbole hier eintragen.
// Die Klasse "lucide" bleibt am Symbol, weil Stilregeln sie noch als Merkmal nutzen.
import { forwardRef } from "react";
import type { ForwardRefExoticComponent, RefAttributes, SVGProps } from "react";
import type { Icon as PhosphorIcon, IconWeight } from "@phosphor-icons/react";
import {
  AppleLogo as PhAppleLogo,
  Archive as PhArchive,
  ArrowClockwise as PhArrowClockwise,
  ArrowCounterClockwise as PhArrowCounterClockwise,
  ArrowDownRight as PhArrowDownRight,
  ArrowElbowDownLeft as PhArrowElbowDownLeft,
  ArrowLeft as PhArrowLeft,
  ArrowRight as PhArrowRight,
  ArrowSquareOut as PhArrowSquareOut,
  ArrowUpRight as PhArrowUpRight,
  ArrowsClockwise as PhArrowsClockwise,
  ArrowsInSimple as PhArrowsInSimple,
  ArrowsOutSimple as PhArrowsOutSimple,
  Bank as PhBank,
  Bell as PhBell,
  BookmarkSimple as PhBookmarkSimple,
  Books as PhBooks,
  Buildings as PhBuildings,
  CalendarBlank as PhCalendarBlank,
  CalendarCheck as PhCalendarCheck,
  CalendarDots as PhCalendarDots,
  Camera as PhCamera,
  CaretDown as PhCaretDown,
  CaretLeft as PhCaretLeft,
  CaretRight as PhCaretRight,
  CaretUp as PhCaretUp,
  ChatCircle as PhChatCircle,
  ChatCircleDots as PhChatCircleDots,
  ChatText as PhChatText,
  Check as PhCheck,
  CheckCircle as PhCheckCircle,
  CheckSquare as PhCheckSquare,
  Circle as PhCircle,
  CircleDashed as PhCircleDashed,
  CircleNotch as PhCircleNotch,
  Clock as PhClock,
  ClockCountdown as PhClockCountdown,
  ClockCounterClockwise as PhClockCounterClockwise,
  CloudArrowUp as PhCloudArrowUp,
  CloudSlash as PhCloudSlash,
  Coins as PhCoins,
  Compass as PhCompass,
  Copy as PhCopy,
  CopySimple as PhCopySimple,
  CreditCard as PhCreditCard,
  Crown as PhCrown,
  Database as PhDatabase,
  Desktop as PhDesktop,
  DeviceMobile as PhDeviceMobile,
  Devices as PhDevices,
  Diamond as PhDiamond,
  DotsSixVertical as PhDotsSixVertical,
  DotsThree as PhDotsThree,
  DotsThreeVertical as PhDotsThreeVertical,
  DownloadSimple as PhDownloadSimple,
  EnvelopeSimple as PhEnvelopeSimple,
  Eye as PhEye,
  FileText as PhFileText,
  FilmSlate as PhFilmSlate,
  FilmStrip as PhFilmStrip,
  Fire as PhFire,
  Flag as PhFlag,
  Flask as PhFlask,
  FolderOpen as PhFolderOpen,
  FolderSimple as PhFolderSimple,
  FolderSimplePlus as PhFolderSimplePlus,
  GearSix as PhGearSix,
  Gift as PhGift,
  Heart as PhHeart,
  Image as PhImage,
  ImageBroken as PhImageBroken,
  ImageSquare as PhImageSquare,
  Info as PhInfo,
  Key as PhKey,
  Layout as PhLayout,
  Lightbulb as PhLightbulb,
  Lightning as PhLightning,
  Link as PhLink,
  LinkSimple as PhLinkSimple,
  List as PhList,
  ListChecks as PhListChecks,
  ListNumbers as PhListNumbers,
  Lock as PhLock,
  MagnifyingGlass as PhMagnifyingGlass,
  MagnifyingGlassMinus as PhMagnifyingGlassMinus,
  MapPin as PhMapPin,
  Minus as PhMinus,
  Notebook as PhNotebook,
  Package as PhPackage,
  PaperPlaneTilt as PhPaperPlaneTilt,
  PencilSimple as PhPencilSimple,
  Play as PhPlay,
  Plus as PhPlus,
  Power as PhPower,
  Prohibit as PhProhibit,
  ProhibitInset as PhProhibitInset,
  Pulse as PhPulse,
  Question as PhQuestion,
  Quotes as PhQuotes,
  RadioButton as PhRadioButton,
  Receipt as PhReceipt,
  Repeat as PhRepeat,
  SealCheck as PhSealCheck,
  ShareNetwork as PhShareNetwork,
  Shield as PhShield,
  ShieldCheck as PhShieldCheck,
  ShieldWarning as PhShieldWarning,
  Shuffle as PhShuffle,
  SignOut as PhSignOut,
  SlidersHorizontal as PhSlidersHorizontal,
  Smiley as PhSmiley,
  SpeakerHigh as PhSpeakerHigh,
  SpeakerLow as PhSpeakerLow,
  SpeakerSlash as PhSpeakerSlash,
  Square as PhSquare,
  SquaresFour as PhSquaresFour,
  Stack as PhStack,
  Sun as PhSun,
  Target as PhTarget,
  TextB as PhTextB,
  TextItalic as PhTextItalic,
  TextUnderline as PhTextUnderline,
  Timer as PhTimer,
  Trash as PhTrash,
  Tray as PhTray,
  TrayArrowUp as PhTrayArrowUp,
  UploadSimple as PhUploadSimple,
  UserCheck as PhUserCheck,
  UserFocus as PhUserFocus,
  UserGear as PhUserGear,
  UserPlus as PhUserPlus,
  Users as PhUsers,
  UsersThree as PhUsersThree,
  VideoCamera as PhVideoCamera,
  Wallet as PhWallet,
  Warning as PhWarning,
  X as PhX,
  XCircle as PhXCircle,
} from "@phosphor-icons/react";

export type LucideProps = Omit<SVGProps<SVGSVGElement>, "ref"> & {
  size?: number | string;
  strokeWidth?: number | string;
  absoluteStrokeWidth?: boolean;
  color?: string;
};
export type LucideIcon = ForwardRefExoticComponent<LucideProps & RefAttributes<SVGSVGElement>>;

// Grundstil aller Symbole: "duotone" (Linie + leichte Tonflaeche, Emres Wahl 04.12.2026)
// oder "regular" (nur Linie). Gefuellte Symbole bleiben gefuellt, fette bleiben fett.
const GRUNDSTIL: IconWeight = "duotone";

// Bei diesen Symbolen ist die zweite Farbflaeche nur ein Kasten oder Kreis
// hinter dem Zeichen (Plus, Pfeile, Punkte, Liste). Das wirkt wie ein
// Hintergrund und nicht wie ein Teil des Symbols, darum ohne Flaeche.
const OHNE_FLAECHE = new Set<PhosphorIcon>([
  PhX, PhPlus, PhMinus, PhCheck, PhDotsThree, PhDotsThreeVertical, PhDotsSixVertical,
  PhArrowsOutSimple, PhArrowsInSimple, PhCircleNotch, PhArrowClockwise, PhArrowsClockwise,
  PhArrowCounterClockwise, PhClockCounterClockwise, PhList, PhListChecks, PhListNumbers,
  PhUploadSimple, PhDownloadSimple, PhTextItalic,
]);

function symbol(Ph: PhosphorIcon, name: string): LucideIcon {
  const S = forwardRef<SVGSVGElement, LucideProps>(function S(
    { size = 24, strokeWidth, absoluteStrokeWidth: _a, fill, color, className, ...rest },
    ref,
  ) {
    const staerke = Number(strokeWidth ?? 2);
    let weight: IconWeight = staerke >= 2.4 ? "bold" : staerke <= 1.25 ? "light" : OHNE_FLAECHE.has(Ph) ? "regular" : GRUNDSTIL;
    const gefuellt = fill != null && fill !== "none";
    if (gefuellt) weight = "fill";
    const farbe = color ?? (gefuellt && fill !== "currentColor" ? String(fill) : undefined);
    return (
      <Ph
        ref={ref}
        size={size}
        weight={weight}
        color={farbe}
        className={className ? `lucide ${className}` : "lucide"}
        {...(rest as object)}
      />
    );
  });
  S.displayName = name;
  return S;
}

export const Flame = symbol(PhFire, "Flame");
export const Activity = symbol(PhPulse, "Activity");
export const AlertTriangle = symbol(PhWarning, "AlertTriangle");
export const Apple = symbol(PhAppleLogo, "Apple");
export const Archive = symbol(PhArchive, "Archive");
export const ArchiveRestore = symbol(PhTrayArrowUp, "ArchiveRestore");
export const ArrowDownRight = symbol(PhArrowDownRight, "ArrowDownRight");
export const ArrowLeft = symbol(PhArrowLeft, "ArrowLeft");
export const ArrowRight = symbol(PhArrowRight, "ArrowRight");
export const ArrowUpRight = symbol(PhArrowUpRight, "ArrowUpRight");
export const BadgeCheck = symbol(PhSealCheck, "BadgeCheck");
export const Ban = symbol(PhProhibit, "Ban");
export const Bell = symbol(PhBell, "Bell");
export const Bold = symbol(PhTextB, "Bold");
export const Bookmark = symbol(PhBookmarkSimple, "Bookmark");
export const Building2 = symbol(PhBuildings, "Building2");
export const CalendarCheck = symbol(PhCalendarCheck, "CalendarCheck");
export const CalendarClock = symbol(PhCalendarBlank, "CalendarClock");
export const CalendarDays = symbol(PhCalendarDots, "CalendarDays");
export const Camera = symbol(PhCamera, "Camera");
export const Check = symbol(PhCheck, "Check");
export const CheckCircle2 = symbol(PhCheckCircle, "CheckCircle2");
export const CheckSquare = symbol(PhCheckSquare, "CheckSquare");
export const ChevronDown = symbol(PhCaretDown, "ChevronDown");
export const ChevronLeft = symbol(PhCaretLeft, "ChevronLeft");
export const ChevronRight = symbol(PhCaretRight, "ChevronRight");
export const ChevronUp = symbol(PhCaretUp, "ChevronUp");
export const Circle = symbol(PhCircle, "Circle");
export const CircleCheck = symbol(PhCheckCircle, "CircleCheck");
export const CircleDashed = symbol(PhCircleDashed, "CircleDashed");
export const CircleDot = symbol(PhRadioButton, "CircleDot");
export const CircleHelp = symbol(PhQuestion, "CircleHelp");
export const CircleSlash = symbol(PhProhibit, "CircleSlash");
export const CircleSlash2 = symbol(PhProhibitInset, "CircleSlash2");
export const Clapperboard = symbol(PhFilmSlate, "Clapperboard");
export const Clock = symbol(PhClock, "Clock");
export const ClockAlert = symbol(PhClockCountdown, "ClockAlert");
export const CloudOff = symbol(PhCloudSlash, "CloudOff");
export const CloudUpload = symbol(PhCloudArrowUp, "CloudUpload");
export const Coins = symbol(PhCoins, "Coins");
export const Compass = symbol(PhCompass, "Compass");
export const Copy = symbol(PhCopy, "Copy");
export const CopyPlus = symbol(PhCopySimple, "CopyPlus");
export const CornerDownLeft = symbol(PhArrowElbowDownLeft, "CornerDownLeft");
export const CreditCard = symbol(PhCreditCard, "CreditCard");
export const Crown = symbol(PhCrown, "Crown");
export const Database = symbol(PhDatabase, "Database");
export const Download = symbol(PhDownloadSimple, "Download");
export const Ellipsis = symbol(PhDotsThree, "Ellipsis");
export const ExternalLink = symbol(PhArrowSquareOut, "ExternalLink");
export const Eye = symbol(PhEye, "Eye");
export const FileText = symbol(PhFileText, "FileText");
export const Film = symbol(PhFilmStrip, "Film");
export const Flag = symbol(PhFlag, "Flag");
export const FlaskConical = symbol(PhFlask, "FlaskConical");
export const FolderHeart = symbol(PhFolderSimple, "FolderHeart");
export const FolderOpen = symbol(PhFolderOpen, "FolderOpen");
export const FolderPlus = symbol(PhFolderSimplePlus, "FolderPlus");
export const Gem = symbol(PhDiamond, "Gem");
export const Gift = symbol(PhGift, "Gift");
export const GripVertical = symbol(PhDotsSixVertical, "GripVertical");
export const Heart = symbol(PhHeart, "Heart");
export const History = symbol(PhClockCounterClockwise, "History");
export const Image = symbol(PhImage, "Image");
export const ImageOff = symbol(PhImageBroken, "ImageOff");
export const ImagePlus = symbol(PhImageSquare, "ImagePlus");
export const Inbox = symbol(PhTray, "Inbox");
export const Info = symbol(PhInfo, "Info");
export const Italic = symbol(PhTextItalic, "Italic");
export const KeyRound = symbol(PhKey, "KeyRound");
export const Landmark = symbol(PhBank, "Landmark");
export const Layers = symbol(PhStack, "Layers");
export const LayoutDashboard = symbol(PhSquaresFour, "LayoutDashboard");
export const LayoutGrid = symbol(PhSquaresFour, "LayoutGrid");
export const Library = symbol(PhBooks, "Library");
export const Link = symbol(PhLink, "Link");
export const Link2 = symbol(PhLinkSimple, "Link2");
export const List = symbol(PhList, "List");
export const ListChecks = symbol(PhListChecks, "ListChecks");
export const ListOrdered = symbol(PhListNumbers, "ListOrdered");
export const Loader2 = symbol(PhCircleNotch, "Loader2");
export const Lock = symbol(PhLock, "Lock");
export const LogOut = symbol(PhSignOut, "LogOut");
export const Mail = symbol(PhEnvelopeSimple, "Mail");
export const MapPin = symbol(PhMapPin, "MapPin");
export const Maximize2 = symbol(PhArrowsOutSimple, "Maximize2");
export const Minimize2 = symbol(PhArrowsInSimple, "Minimize2");
export const MessageCircle = symbol(PhChatCircle, "MessageCircle");
export const MessageCircleQuestion = symbol(PhChatCircleDots, "MessageCircleQuestion");
export const MessageSquare = symbol(PhChatText, "MessageSquare");
export const Minus = symbol(PhMinus, "Minus");
export const MonitorDown = symbol(PhDesktop, "MonitorDown");
export const MonitorSmartphone = symbol(PhDevices, "MonitorSmartphone");
export const MoreHorizontal = symbol(PhDotsThree, "MoreHorizontal");
export const MoreVertical = symbol(PhDotsThreeVertical, "MoreVertical");
export const NotebookPen = symbol(PhNotebook, "NotebookPen");
export const PackageCheck = symbol(PhPackage, "PackageCheck");
export const PanelsTopLeft = symbol(PhLayout, "PanelsTopLeft");
export const Pencil = symbol(PhPencilSimple, "Pencil");
export const Play = symbol(PhPlay, "Play");
export const Plus = symbol(PhPlus, "Plus");
export const Power = symbol(PhPower, "Power");
export const Quote = symbol(PhQuotes, "Quote");
export const Radar = symbol(PhDeviceMobile, "Radar");
export const ReceiptText = symbol(PhReceipt, "ReceiptText");
export const RefreshCw = symbol(PhArrowsClockwise, "RefreshCw");
export const Repeat2 = symbol(PhRepeat, "Repeat2");
export const RotateCcw = symbol(PhArrowCounterClockwise, "RotateCcw");
export const RotateCw = symbol(PhArrowClockwise, "RotateCw");
export const ScanFace = symbol(PhUserFocus, "ScanFace");
export const Search = symbol(PhMagnifyingGlass, "Search");
export const SearchX = symbol(PhMagnifyingGlassMinus, "SearchX");
export const Send = symbol(PhPaperPlaneTilt, "Send");
export const Settings = symbol(PhGearSix, "Settings");
export const Share2 = symbol(PhShareNetwork, "Share2");
export const Shield = symbol(PhShield, "Shield");
export const ShieldAlert = symbol(PhShieldWarning, "ShieldAlert");
export const ShieldCheck = symbol(PhShieldCheck, "ShieldCheck");
export const Shuffle = symbol(PhShuffle, "Shuffle");
export const SlidersHorizontal = symbol(PhSlidersHorizontal, "SlidersHorizontal");
export const Smartphone = symbol(PhDeviceMobile, "Smartphone");
export const Smile = symbol(PhSmiley, "Smile");
export const Sparkle = symbol(PhLightbulb, "Sparkle");
export const Sparkles = symbol(PhCompass, "Sparkles");
export const Square = symbol(PhSquare, "Square");
export const Sun = symbol(PhSun, "Sun");
export const Target = symbol(PhTarget, "Target");
export const Timer = symbol(PhTimer, "Timer");
export const Trash2 = symbol(PhTrash, "Trash2");
export const TriangleAlert = symbol(PhWarning, "TriangleAlert");
export const Underline = symbol(PhTextUnderline, "Underline");
export const Upload = symbol(PhUploadSimple, "Upload");
export const UploadCloud = symbol(PhCloudArrowUp, "UploadCloud");
export const UserCheck = symbol(PhUserCheck, "UserCheck");
export const UserCog = symbol(PhUserGear, "UserCog");
export const UserPlus = symbol(PhUserPlus, "UserPlus");
export const UserRoundCog = symbol(PhUserGear, "UserRoundCog");
export const Users = symbol(PhUsers, "Users");
export const UsersRound = symbol(PhUsersThree, "UsersRound");
export const Video = symbol(PhVideoCamera, "Video");
export const Volume1 = symbol(PhSpeakerLow, "Volume1");
export const Volume2 = symbol(PhSpeakerHigh, "Volume2");
export const VolumeX = symbol(PhSpeakerSlash, "VolumeX");
export const Wallet = symbol(PhWallet, "Wallet");
export const X = symbol(PhX, "X");
export const XCircle = symbol(PhXCircle, "XCircle");
export const Zap = symbol(PhLightning, "Zap");
