
import React, { Suspense, useState, useCallback, useEffect, useRef } from 'react';
import { 
  LayoutDashboard, 
  Map as MapIcon, 
  PlayCircle, 
  ChevronRight,
  Database,
  Settings,
  Save,
  Download,
  Navigation,
  X
} from 'lucide-react';
import JSZip from 'jszip';
import { AppState, NodeType } from './types';
import { loadProjectFromStorage, saveProjectToStorage } from './services/projectStorage';
import { tr } from './i18n/tr';
const AdminDashboard = React.lazy(() => import('./components/AdminDashboard'));
const MapEditor = React.lazy(() => import('./components/MapEditor'));
const MapSimulator = React.lazy(() => import('./components/MapSimulator'));
const RoadDesigner = React.lazy(() => import('./components/RoadDesigner'));

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'admin' | 'editor' | 'simulator' | 'road'>('admin');
  const projectInputRef = useRef<HTMLInputElement>(null);
  const initialState: AppState = {
    currentEvent: "",
    mapImage: null,
    firms: [],
    mapData: {
      nodes: [],
      edges: [],
      zones: []
    },
    roadData: {
      nodes: [],
      edges: [],
      zones: []
    },
    lastScanResults: [],
    lastScanPreview: null
  };
  const [state, setState] = useState<AppState>(initialState);
  const [hasLoadedStorage, setHasLoadedStorage] = useState(false);
  const [isEventModalOpen, setIsEventModalOpen] = useState(false);
  const [eventNameInput, setEventNameInput] = useState('');
  const [scanStatus, setScanStatus] = useState<{ active: boolean; nextName?: string; isPaused: boolean } | null>(null);
  const scanControlsRef = useRef<{ togglePause: () => void; cancel: () => void } | null>(null);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [uiModal, setUiModal] = useState<{ title: string; message: string } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportTargets, setExportTargets] = useState({ dataOnly: true, flutter: false, reactNative: false });

  useEffect(() => {
    const saved = loadProjectFromStorage();
    if (saved) {
      setState(saved);
    }
    setHasLoadedStorage(true);
  }, []);

  useEffect(() => {
    saveProjectToStorage(state);
  }, [state]);

  useEffect(() => {
    if (!hasLoadedStorage) return;
    if (!state.currentEvent) {
      setEventNameInput('');
      setIsEventModalOpen(true);
    }
  }, [hasLoadedStorage, state.currentEvent]);

  const handleUpdateState = useCallback((newState: Partial<AppState>) => {
    setState(prev => ({ ...prev, ...newState }));
  }, []);

  const openUiModal = useCallback((message: string, title = 'Bilgi') => {
    setUiModal({ title, message });
  }, []);

  const handleResetProject = useCallback(() => {
    setState(initialState);
  }, [initialState]);

  const downloadProject = () => {
    const exportState: AppState = {
      ...state,
      roadData: state.roadData
        ? { ...state.roadData, roadStrokes: state.roadData.roadStrokes || [] }
        : { nodes: [], edges: [], zones: [], roadStrokes: [] }
    };
    const dataStr = JSON.stringify(exportState, null, 2);
    const dataUri = 'data:application/json;charset=utf-8,'+ encodeURIComponent(dataStr);
    const safeName = (state.currentEvent || 'etkinlik').trim().replace(/\s+/g, '_');
    const now = new Date();
    const timestamp = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0')
    ].join('') + '_' + [
      String(now.getHours()).padStart(2, '0'),
      String(now.getMinutes()).padStart(2, '0'),
      String(now.getSeconds()).padStart(2, '0')
    ].join('');
    const exportFileDefaultName = `${safeName}_${timestamp}_proje_paketi.json`;
    const linkElement = document.createElement('a');
    linkElement.setAttribute('href', dataUri);
    linkElement.setAttribute('download', exportFileDefaultName);
    linkElement.click();
  };

  const getTimestamp = () => {
    const now = new Date();
    return [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0')
    ].join('') + '_' + [
      String(now.getHours()).padStart(2, '0'),
      String(now.getMinutes()).padStart(2, '0'),
      String(now.getSeconds()).padStart(2, '0')
    ].join('');
  };

  const getSafeBaseName = () => {
    const raw = (state.currentEvent || 'etkinlik').trim() || 'etkinlik';
    return raw.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'etkinlik';
  };

  const buildReadme = (target: 'data' | 'flutter' | 'react_native') => {
    const targetLabel = target === 'react_native' ? 'react-native' : target === 'data' ? 'data-only' : target;
    return [
      'Offline Data Package',
      `Target: ${targetLabel}`,
      `Event: ${state.currentEvent || 'N/A'}`,
      '',
      'Quick Start:',
      target === 'data' ? '1) Copy the data folder into your app assets.' : '1) Copy the target folder into your mobile app assets.',
      '2) Load data/index.json as the single entry point.',
      '3) Use map_image from index.json to render the map.',
      '4) Use map_data for booth/POI placement and labels.',
      '5) Use road_data for navigation routing.',
      '',
      'Folder Layout:',
      '- guide/README.md: detailed integration steps',
      '- data/index.json: target-specific entry point',
      '- data/app_state.json or appState.json: full project state',
      '- data/map_data.json or mapData.json: nodes/edges/zones',
      '- data/road_data.json or roadData.json: road graph + road strokes',
      '- data/firms.json: firm list',
      '- data/pois.json: POI and gate list',
      '- assets/mapImage.*: map image (if available)',
      '- manifest.json: metadata and counts',
      '- schemas/: data shape references',
      '- scripts/: sample loaders',
      '',
      'Notes:',
      '- Coordinates are percentage-based (0-100).',
      '- Nodes include booth, corridor, gate, and POI types.',
      '- Range labels like 1A-09a-n can map to multiple firms.',
      '- ETA suggestion: (base distance + hall transitions) * 0.85, hall transition = +2 min.'
    ].join('\n');
  };

  const buildReactNativeScript = () => {
    return [
      "// Example React Native loader",
      "import data from '../data/index.json';",
      '',
      '// data.mapData.nodes, data.mapData.edges, data.mapData.zones',
      '// data.roadData.nodes, data.roadData.edges, data.roadData.roadStrokes',
      '// data.firms, data.mapImage',
      'console.log(data);'
    ].join('\n');
  };

  const buildFlutterScript = () => {
    return [
      '// Example Flutter loader',
      "import 'dart:convert';",
      "import 'package:flutter/services.dart' show rootBundle;",
      '',
      "Future<Map<String, dynamic>> loadAppState() async {",
      "  final raw = await rootBundle.loadString('data/appState.json');",
      '  return json.decode(raw) as Map<String, dynamic>;',
      '}',
      ''
    ].join('\n');
  };

  const buildManifest = (target: 'data' | 'flutter' | 'react_native') => {
    const zones = state.mapData.zones || [];
    const roadData = state.roadData || { nodes: [], edges: [], roadStrokes: [] };
    return {
      schemaVersion: 1,
      target,
      eventName: state.currentEvent || '',
      createdAt: new Date().toISOString(),
      counts: {
        firms: state.firms.length,
        nodes: state.mapData.nodes.length,
        edges: state.mapData.edges.length,
        zones: zones.length,
        roadNodes: roadData.nodes.length,
        roadEdges: roadData.edges.length,
        roadStrokes: roadData.roadStrokes?.length || 0
      },
      hasMapImage: Boolean(state.mapImage),
      entryPoint: 'data/index.json',
      schemas: ['schemas/index.json', 'schemas/map_data.json', 'schemas/road_data.json']
    };
  };

  const buildGuide = (target: 'data' | 'flutter' | 'react_native') => {
    const targetLabel = target === 'react_native' ? 'react-native' : target === 'data' ? 'data-only' : target;
    const lines = [
      '# Mobil Yerlesim Kilavuzu',
      '',
      `Hedef: ${targetLabel}`,
      '',
      '## 1) Dosyalari Projeye Kopyalayin',
      target === 'data' ? '- data/ klasorunu mobil projenizin assets alanina alin.' : `- ${target}/ klasorunu mobil projenizin assets alanina alin.`,
      '- assets/mapImage.* dosyasi harita gorselidir.',
      '',
      '## 2) Giris Noktasi',
      '- data/index.json dosyasini okuyun.',
      '- map_image alanini harita gorseli olarak kullanin.',
      '- map_data icindeki nodes/edges/zones etiketlemeyi icerir.',
      '- road_data icindeki nodes/edges yollari ve rota grafini icerir.',
      '',
      '## 3) Koordinatlar',
      '- x/y degerleri 0-100 araliginda yuzde bazlidir.',
      '- Gosterimde goruntu boyutuna gore orantilayin.',
      '',
      '## 4) POI ve Firmalar',
      '- firms.json: firma listesi',
      '- pois.json: POI ve gate listesi',
      '- POI seciminde salon icinde yoksa en yakin POI diger salonlardan secilebilir.',
      '',
      '## 5) Arama Mantigi',
      '- Arama firma adina ve stant numarasina gore calisir.',
      '- Secimden sonra node map_data.nodes icinden resolve edilir.',
      '',
      '## 6) Paylasilan Stantlar',
      '- Ornek: 1A-09a-n birden fazla firmayi kapsar.',
      '- Uygulamada gerekirse bu aralikla eslesen firmalar listelenebilir.',
      '',
      '## 7) Navigasyon Ornegi',
      '- Baslangic ve varis noktasini road_data grafine baglayin (en yakin yol segmenti).',
      '- Dijkstra/A* ile yol bulun, polylineda cizin.',
      '- Tahmini varis = (mesafe tabani + salon gecisi) * 0.85',
      '- Salon gecisi: rota uzerindeki benzersiz salon sayisi * 2 dk.',
      '',
      '## 8) Onerilen Cache',
      '- index.json ve mapImage.* dosyasini cihazda cacheleyin.',
      '',
      '## Notlar',
      '- Paylasilan stantlar (ornegin 1A-09a-n) birden cok firmaya karsilik gelebilir.',
      '- map_data.nodes icerisinde BOOTH/POI/GATE/CORRIDOR tipleri bulunur.',
      '- road_data.nodes sadece yol grafigi icindir (koridor tipi).'
    ];
    return lines.join('\n');
  };

  const buildNavigationGuide = () => {
    return [
      '# Navigasyon Ornekleri',
      '',
      'Bu dokuman road_data ile rota hesaplama icin ornek akisi anlatir.',
      '',
      '## 1) Baslangic/Varis Noktasini Yola Baglama',
      '- road_data.nodes ve road_data.edges ile yol grafini kurun.',
      '- Secilen stand/POI noktasini en yakin yol segmentine projekte edin.',
      '- Projeksiyon noktasini gecici node olarak grafte baglayin.',
      '',
      '### JS/TS Ornek (Ozet)',
      '```ts',
      'const roadNodes = data.roadData.nodes;',
      'const roadEdges = data.roadData.edges;',
      'const snapped = projectToNearestSegment(startPoint, roadNodes, roadEdges);',
      'const graph = addTempNode(roadNodes, roadEdges, snapped);',
      'const path = dijkstra(graph.nodes, graph.edges, graph.startId, graph.endId);',
      '```',
      '',
      '### Dart Ornek (Ozet)',
      '```dart',
      'final roadNodes = List<Map<String, dynamic>>.from(data["road_data"]["nodes"]);',
      'final roadEdges = List<Map<String, dynamic>>.from(data["road_data"]["edges"]);',
      'final snapped = projectToNearestSegment(startPoint, roadNodes, roadEdges);',
      'final graph = addTempNode(roadNodes, roadEdges, snapped);',
      'final path = dijkstra(graph.nodes, graph.edges, graph.startId, graph.endId);',
      '```',
      '',
      '## 2) Rota Hesabi',
      '- Dijkstra veya A* ile en kisa yolu bulun.',
      '- Bulunan node dizisini polyline olarak cizin.',
      '',
      '## 3) Tahmini Varis',
      '- Mesafe tabani: yol uzunlugu / hiz katsayisi.',
      '- Salon gecisi: rota uzerindeki benzersiz salon sayisi * 2 dk.',
      '- Toplam: (mesafe tabani + salon gecisi) * 0.85.',
      '',
      '## 4) Notlar',
      '- Ornek ekran akisini uygulama icinde kendiniz uyarlayin.'
    ].join('\n');
  };

  const buildPackageMap = (target: 'data' | 'flutter' | 'react_native') => {
    const targetLabel = target === 'react_native' ? 'react-native' : target === 'data' ? 'data-only' : target;
    return [
      '# Paket Icerigi ve Kullanimi',
      '',
      `Hedef: ${targetLabel}`,
      '',
      '## Ana Dosyalar',
      '- data/index.json: Uygulamanin tek giris noktasi (tum veri burada).',
      '- data/app_state.json veya appState.json: Orijinal uygulama verisi.',
      '- data/map_data.json veya mapData.json: nodes/edges/zones bilgisi.',
      '- data/road_data.json veya roadData.json: yol grafigi (nodes/edges/roadStrokes).',
      '- data/firms.json: Firma listesi.',
      '- data/pois.json: POI ve gate listesi.',
      '- assets/mapImage.*: Harita gorseli (varsa).',
      '- manifest.json: Paket metadata ve sayimlar.',
      '',
      '## Klasorler',
      '- guide/: Detayli yerlestirme kilavuzu.',
      '- guide/NAVIGATION.md: Rota hesaplama ve ETA ornekleri.',
      '- schemas/: Veri semalari (alan isimleri ve yapilar).',
      '- scripts/: Ornek veri yukleme kodlari.',
      target === 'data' ? '- mobil_yapi/: (data-only paketinde yok).' : '- mobil_yapi/: Hazir modul/widget ornekleri.',
      '',
      '## Neler Yapilabilir',
      '- Offline harita goruntuleme ve nokta yerlestirme.',
      '- Arama (Neredesiniz / Hedef) ve POI kisa yollar.',
      '- Baslangic-hedef arasi rota cizimi (road_data grafi ile).',
      '- Paylasilan stantlar icin coklu firma listesi.',
      '- POI fallback (salon icinde yoksa diger salonlardan en yakin).',
      '- Dilerseniz ok/animasyon ekleyebilirsiniz.',
      '',
      '## Arama Kurallari',
      '- Firmalar: name ve boothNumber uzerinden aranir.',
      '- Booth node: linkedFirmId varsa dogrudan baglanir; yoksa label ile boothNumber eslesir.',
      '',
      '## POI Kurallari',
      '- EXIT aramasinda EXIT + ENTRANCE + GATE birlikte degerlendirilir.',
      '- CAFE/WC gibi etiketler POI tipinden secilir.',
      '',
      '## Ek Notlar (Mobil)',
      '- Harita ve overlay icin zoom/pan sinirlari tavsiye edilir.',
      '- ETA icin salon gecisi + mesafe katsayisi kullanilabilir.',
      '- Isterseniz firma filtreleri (eslesen/eslesmeyen) ekleyebilirsiniz.',
      '',
      '## Notlar',
      '- Koordinatlar yuzde bazlidir (0-100).',
      '- Paylasilan stant etiketleri birden fazla firmaya karsilik gelebilir.'
    ].join('\n');
  };

  const buildFlutterIndex = (pois: typeof state.mapData.nodes) => {
    return {
      event_name: state.currentEvent || '',
      map_image: state.mapImage,
      map_data: state.mapData,
      road_data: state.roadData || { nodes: [], edges: [], zones: [], roadStrokes: [] },
      firms: state.firms,
      pois,
      last_scan_results: state.lastScanResults,
      last_scan_preview: state.lastScanPreview,
      navigation_meta: {
        hall_transition_minutes: 2,
        eta_multiplier: 0.85
      }
    };
  };

  const buildReactIndex = (pois: typeof state.mapData.nodes) => {
    return {
      eventName: state.currentEvent || '',
      mapImage: state.mapImage,
      mapData: state.mapData,
      roadData: state.roadData || { nodes: [], edges: [], zones: [], roadStrokes: [] },
      firms: state.firms,
      pois,
      lastScanResults: state.lastScanResults,
      lastScanPreview: state.lastScanPreview,
      navigationMeta: {
        hallTransitionMinutes: 2,
        etaMultiplier: 0.85
      }
    };
  };

  const buildFlutterWidget = () => {
    return [
      "import 'dart:convert';",
      "import 'package:flutter/material.dart';",
      "import 'package:flutter/services.dart' show rootBundle;",
      '',
      'class OfflineKrokiView extends StatefulWidget {',
      '  const OfflineKrokiView({super.key});',
      '  @override',
      '  State<OfflineKrokiView> createState() => _OfflineKrokiViewState();',
      '}',
      '',
      'class _OfflineKrokiViewState extends State<OfflineKrokiView> {',
      '  Map<String, dynamic>? data;',
      '  String startQuery = "";',
      '  String endQuery = "";',
      '  Map<String, dynamic>? startChoice;',
      '  Map<String, dynamic>? endChoice;',
      '  List<Map<String, dynamic>> searchResults = [];',
      '  bool searchForStart = true;',
      '',
      '  Future<void> loadData() async {',
      "    final raw = await rootBundle.loadString('flutter/data/index.json');",
      '    setState(() => data = json.decode(raw) as Map<String, dynamic>);',
      '  }',
      '',
      '  @override',
      '  void initState() {',
      '    super.initState();',
      '    loadData();',
      '  }',
      '',
      '  List<Map<String, dynamic>> get nodes => List<Map<String, dynamic>>.from(data?["map_data"]["nodes"] ?? []);',
      '  List<Map<String, dynamic>> get roadNodes => List<Map<String, dynamic>>.from(data?["road_data"]["nodes"] ?? []);',
      '  List<Map<String, dynamic>> get roadEdges => List<Map<String, dynamic>>.from(data?["road_data"]["edges"] ?? []);',
      '  List<Map<String, dynamic>> get firms => List<Map<String, dynamic>>.from(data?["firms"] ?? []);',
      '',
      '  List<Map<String, dynamic>> get boothNodes => nodes.where((n) => n["type"] == "booth").toList();',
      '  List<Map<String, dynamic>> get poiNodes => nodes.where((n) => n["type"] == "poi" || n["type"] == "gate").toList();',
      '',
      '  Map<String, String>? extractRangeToken(String value) {',
      '    final reg = RegExp(r"([A-Za-z0-9]+-\\d+)([A-Za-z])\\s*-\\s*([A-Za-z])");',
      '    final match = reg.firstMatch(value);',
      '    if (match == null) return null;',
      '    return {"base": match.group(1)!, "start": match.group(2)!, "end": match.group(3)!};',
      '  }',
      '',
      '  Map<String, String>? extractSingleToken(String value) {',
      '    final reg = RegExp(r"([A-Za-z0-9]+-\\d+)([A-Za-z])?");',
      '    final match = reg.firstMatch(value);',
      '    if (match == null) return null;',
      '    return {"base": match.group(1)!, "letter": match.group(2) ?? ""};',
      '  }',
      '',
      '  List<Map<String, dynamic>> getSharedFirmsForLabel(String label) {',
      '    final range = extractRangeToken(label);',
      '    if (range == null) return [];',
      '    final base = range["base"]!.toLowerCase();',
      '    final start = range["start"]!.toLowerCase().codeUnitAt(0);',
      '    final end = range["end"]!.toLowerCase().codeUnitAt(0);',
      '    return firms.where((f) {',
      '      final token = extractSingleToken((f["boothNumber"] ?? "").toString());',
      '      if (token == null || token["letter"]!.isEmpty) return false;',
      '      if (token["base"]!.toLowerCase() != base) return false;',
      '      final code = token["letter"]!.toLowerCase().codeUnitAt(0);',
      '      return code >= start && code <= end;',
      '    }).cast<Map<String, dynamic>>().toList();',
      '  }',
      '',
      '  String normalize(String value) => value.toLowerCase().replaceAll(" ", "");',
      '',
      '  Map<String, dynamic>? findFirmByNode(Map<String, dynamic> node) {',
      '    final linkedId = node["linkedFirmId"];',
      '    if (linkedId != null) return firms.firstWhere((f) => f["id"] == linkedId, orElse: () => {});',
      '    final label = node["label"] ?? "";',
      '    return firms.firstWhere((f) => normalize(f["boothNumber"] ?? "") == normalize(label), orElse: () => {});',
      '  }',
      '',
      '  void runSearch(String query, {required bool forStart}) {',
      '    final q = query.toLowerCase();',
      '    final results = firms.where((f) {',
      '      final name = (f["name"] ?? "").toLowerCase();',
      '      final booth = (f["boothNumber"] ?? "").toLowerCase();',
      '      return name.contains(q) || booth.contains(q);',
      '    }).map((f) => {',
      '      "kind": "firm",',
      '      "label": f["name"],',
      '      "booth": f["boothNumber"],',
      '      "firmId": f["id"],',
      '      "hall": f["hall"]',
      '    }).toList();',
      '    setState(() {',
      '      searchForStart = forStart;',
      '      searchResults = results;',
      '    });',
      '  }',
      '',
      '  Map<String, dynamic>? resolveChoiceToNode(Map<String, dynamic>? choice) {',
      '    if (choice == null) return null;',
      '    if (choice["kind"] == "firm") {',
      '      final firmId = choice["firmId"];',
      '      return boothNodes.firstWhere((n) => n["linkedFirmId"] == firmId, orElse: () => {});',
      '    }',
      '    return null;',
      '  }',
      '',
      '  Map<String, dynamic>? findNearestPoi(String typeKey, Map<String, dynamic> startNode) {',
      '    final hall = startNode["hall"];',
      '    List<Map<String, dynamic>> matches = poiNodes.where((n) {',
      '      final label = (n["label"] ?? "").toString().toUpperCase();',
      '      if (typeKey == "EXIT") {',
      '        return label == "EXIT" || label == "ENTRANCE" || n["type"] == "gate";',
      '      }',
      '      return n["type"] == "poi" && label == typeKey;',
      '    }).where((n) => hall == null || n["hall"] == hall).toList();',
      '    if (matches.isEmpty) {',
      '      matches = poiNodes.where((n) {',
      '        final label = (n["label"] ?? "").toString().toUpperCase();',
      '        if (typeKey == "EXIT") {',
      '          return label == "EXIT" || label == "ENTRANCE" || n["type"] == "gate";',
      '        }',
      '        return n["type"] == "poi" && label == typeKey;',
      '      }).toList();',
      '    }',
      '    if (matches.isEmpty) return null;',
      '    matches.sort((a, b) {',
      '      final dx1 = (a["x"] as num) - (startNode["x"] as num);',
      '      final dy1 = (a["y"] as num) - (startNode["y"] as num);',
      '      final dx2 = (b["x"] as num) - (startNode["x"] as num);',
      '      final dy2 = (b["y"] as num) - (startNode["y"] as num);',
      '      final d1 = dx1 * dx1 + dy1 * dy1;',
      '      final d2 = dx2 * dx2 + dy2 * dy2;',
      '      return d1.compareTo(d2);',
      '    });',
      '    return matches.first;',
      '  }',
      '',
      '  @override',
      '  Widget build(BuildContext context) {',
      '    if (data == null) return const Center(child: CircularProgressIndicator());',
      '    final mapImage = data!["map_image"] as String?;',
      '    final startNode = resolveChoiceToNode(startChoice ?? {});',
      '    final endNode = resolveChoiceToNode(endChoice ?? {});',
      '    final endLabel = (endNode != null && endNode.isNotEmpty ? endNode["label"] : (endChoice?["booth"] ?? "")) ?? "";',
      '    final sharedFirms = endLabel.isNotEmpty ? getSharedFirmsForLabel(endLabel) : <Map<String, dynamic>>[];',
      '    return Column(',
      '      children: [',
      '        Padding(',
      '          padding: const EdgeInsets.all(12),',
      '          child: Row(',
      '            children: [',
      '              Expanded(',
      '                child: TextField(',
      '                  decoration: const InputDecoration(labelText: "Neredesiniz?"),',
      '                  onChanged: (v) {',
      '                    startQuery = v;',
      '                    runSearch(v, forStart: true);',
      '                  },',
      '                ),',
      '              ),',
      '              const SizedBox(width: 12),',
      '              Expanded(',
      '                child: TextField(',
      '                  decoration: const InputDecoration(labelText: "Hedef Secin"),',
      '                  onChanged: (v) {',
      '                    endQuery = v;',
      '                    runSearch(v, forStart: false);',
      '                  },',
      '                ),',
      '              )',
      '            ],',
      '          ),',
      '        ),',
      '        if (searchResults.isNotEmpty)',
      '          SizedBox(',
      '            height: 120,',
      '            child: ListView.builder(',
      '              itemCount: searchResults.length,',
      '              itemBuilder: (context, idx) {',
      '                final item = searchResults[idx];',
      '                return ListTile(',
      '                  title: Text(item["label"] ?? ""),',
      '                  subtitle: Text(item["booth"] ?? ""),',
      '                  onTap: () {',
      '                    setState(() {',
      '                      if (searchForStart) {',
      '                        startChoice = item;',
      '                      } else {',
      '                        endChoice = item;',
      '                      }',
      '                      searchResults = [];',
      '                    });',
      '                  }',
      '                );',
      '              },',
      '            ),',
      '          ),',
      '        Expanded(',
      '          child: InteractiveViewer(',
      '            minScale: 0.2,',
      '            maxScale: 6,',
      '            child: LayoutBuilder(',
      '              builder: (context, constraints) {',
      '                final w = constraints.maxWidth;',
      '                final h = constraints.maxHeight;',
      '                return Stack(',
      '                  children: [',
      '                    if (mapImage != null) Image.asset("flutter/assets/mapImage.png", width: w, height: h, fit: BoxFit.contain),',
      '                    if (startNode.isNotEmpty && endNode.isNotEmpty)',
      '                      CustomPaint(size: Size(w, h), painter: RoutePainter(startNode, endNode)),',
      '                  ],',
      '                );',
      '              },',
      '            ),',
      '          ),',
      '        ),',
      '        Padding(',
      '          padding: const EdgeInsets.all(12),',
      '          child: Row(',
      '            children: [',
      '              TextButton(onPressed: () {',
      '                if (startNode.isNotEmpty) {',
      '                  final poi = findNearestPoi("WC", startNode);',
      '                  if (poi != null) endChoice = {"kind": "firm", "firmId": poi["linkedFirmId"], "label": poi["label"]};',
      '                }',
      '                setState(() {});',
      '              }, child: const Text("WC")),',
      '              TextButton(onPressed: () {',
      '                if (startNode.isNotEmpty) {',
      '                  final poi = findNearestPoi("CAFE", startNode);',
      '                  if (poi != null) endChoice = {"kind": "firm", "firmId": poi["linkedFirmId"], "label": poi["label"]};',
      '                }',
      '                setState(() {});',
      '              }, child: const Text("CAFE")),',
      '              TextButton(onPressed: () {',
      '                if (startNode.isNotEmpty) {',
      '                  final poi = findNearestPoi("EXIT", startNode);',
      '                  if (poi != null) endChoice = {"kind": "firm", "firmId": poi["linkedFirmId"], "label": poi["label"]};',
      '                }',
      '                setState(() {});',
      '              }, child: const Text("CIKIS")),',
      '              if (sharedFirms.length > 1)',
      '                TextButton(onPressed: () {',
      '                  showModalBottomSheet(',
      '                    context: context,',
      '                    builder: (_) => ListView(',
      '                      children: [',
      '                        const ListTile(title: Text("Paylasilan Stant")),',
      '                        ...sharedFirms.map((f) => ListTile(title: Text(f["name"] ?? ""), subtitle: Text(f["boothNumber"] ?? ""))).toList()',
      '                      ]',
      '                    )',
      '                  );',
      '                }, child: const Text("Paylasilan")),',
      '            ],',
      '          ),',
      '        )',
      '      ],',
      '    );',
      '  }',
      '}',
      '',
      'class RoutePainter extends CustomPainter {',
      '  final Map<String, dynamic> startNode;',
      '  final Map<String, dynamic> endNode;',
      '  RoutePainter(this.startNode, this.endNode);',
      '  @override',
      '  void paint(Canvas canvas, Size size) {',
      '    final paint = Paint()..color = Colors.red..strokeWidth = 3;',
      '    final sx = (startNode["x"] as num) / 100 * size.width;',
      '    final sy = (startNode["y"] as num) / 100 * size.height;',
      '    final ex = (endNode["x"] as num) / 100 * size.width;',
      '    final ey = (endNode["y"] as num) / 100 * size.height;',
      '    canvas.drawLine(Offset(sx, sy), Offset(ex, ey), paint);',
      '  }',
      '  @override',
      '  bool shouldRepaint(covariant CustomPainter oldDelegate) => true;',
      '}',
      ''
    ].join('\n');
  };

  const buildFlutterPubspecSnippet = () => {
    return [
      'flutter:',
      '  assets:',
      '    - flutter/data/index.json',
      '    - flutter/data/app_state.json',
      '    - flutter/data/map_data.json',
      '    - flutter/data/road_data.json',
      '    - flutter/data/firms.json',
      '    - flutter/data/pois.json',
      '    - flutter/assets/'
    ].join('\n');
  };

  const buildReactNativeView = () => {
    return [
      "import React, { useMemo, useState } from 'react';",
      "import { View, Image, StyleSheet, TextInput, FlatList, Text, Pressable, Modal } from 'react-native';",
      "import Svg, { Line, Circle } from 'react-native-svg';",
      "import data from '../data/index.json';",
      '',
      'export const OfflineKrokiView = () => {',
      '  const [size, setSize] = useState({ width: 1, height: 1 });',
      '  const [startQuery, setStartQuery] = useState("");',
      '  const [endQuery, setEndQuery] = useState("");',
      '  const [startChoice, setStartChoice] = useState(null);',
      '  const [endChoice, setEndChoice] = useState(null);',
      '  const [sharedVisible, setSharedVisible] = useState(false);',
      '',
      '  const nodes = useMemo(() => data.mapData?.nodes || [], []);',
      '  const roadNodes = useMemo(() => data.roadData?.nodes || [], []);',
      '  const roadEdges = useMemo(() => data.roadData?.edges || [], []);',
      '  const firms = useMemo(() => data.firms || [], []);',
      '  const boothNodes = useMemo(() => nodes.filter(n => n.type === "booth"), [nodes]);',
      '  const poiNodes = useMemo(() => nodes.filter(n => n.type === "poi" || n.type === "gate"), [nodes]);',
      '',
      '  const filterFirms = (q) => {',
      '    const text = (q || "").toLowerCase();',
      '    return firms.filter(f => {',
      '      const name = (f.name || "").toLowerCase();',
      '      const booth = (f.boothNumber || "").toLowerCase();',
      '      return name.includes(text) || booth.includes(text);',
      '    });',
      '  };',
      '',
      '  const resolveChoiceToNode = (choice) => {',
      '    if (!choice) return null;',
      '    return boothNodes.find(n => n.linkedFirmId === choice.id) || null;',
      '  };',
      '',
      '  const findNearestPoi = (typeKey, startNode) => {',
      '    if (!startNode) return null;',
      '    const hall = startNode.hall;',
      '    const filterByType = (n) => {',
      '      const label = (n.label || "").toUpperCase();',
      '      if (typeKey === "EXIT") return label === "EXIT" || label === "ENTRANCE" || n.type === "gate";',
      '      return n.type === "poi" && label === typeKey;',
      '    };',
      '    let matches = poiNodes.filter(filterByType).filter(n => !hall || n.hall === hall);',
      '    if (matches.length === 0) matches = poiNodes.filter(filterByType);',
      '    if (matches.length === 0) return null;',
      '    return matches.reduce((best, cur) => {',
      '      const bd = Math.hypot(best.x - startNode.x, best.y - startNode.y);',
      '      const cd = Math.hypot(cur.x - startNode.x, cur.y - startNode.y);',
      '      return cd < bd ? cur : best;',
      '    });',
      '  };',
      '',
      '  const startNode = resolveChoiceToNode(startChoice);',
      '  const endNode = resolveChoiceToNode(endChoice);',
      '  const endLabel = (endNode && endNode.label) || (endChoice && endChoice.boothNumber) || "";',
      '  const extractRange = (value) => {',
      '    const match = /([A-Za-z0-9]+-\\d+)([A-Za-z])\\s*-\\s*([A-Za-z])/.exec(value || "");',
      '    if (!match) return null;',
      '    return { base: match[1], start: match[2], end: match[3] };',
      '  };',
      '  const extractSingle = (value) => {',
      '    const match = /([A-Za-z0-9]+-\\d+)([A-Za-z])?/.exec(value || "");',
      '    if (!match) return null;',
      '    return { base: match[1], letter: match[2] || "" };',
      '  };',
      '  const sharedFirms = useMemo(() => {',
      '    const range = extractRange(endLabel);',
      '    if (!range) return [];',
      '    const base = range.base.toLowerCase();',
      '    const start = range.start.toLowerCase().charCodeAt(0);',
      '    const end = range.end.toLowerCase().charCodeAt(0);',
      '    return firms.filter((f) => {',
      '      const token = extractSingle(f.boothNumber);',
      '      if (!token || !token.letter) return false;',
      '      if (token.base.toLowerCase() !== base) return false;',
      '      const code = token.letter.toLowerCase().charCodeAt(0);',
      '      return code >= start && code <= end;',
      '    });',
      '  }, [endLabel, firms]);',
      '',
      '  const sx = startNode ? (startNode.x / 100) * size.width : 0;',
      '  const sy = startNode ? (startNode.y / 100) * size.height : 0;',
      '  const ex = endNode ? (endNode.x / 100) * size.width : 0;',
      '  const ey = endNode ? (endNode.y / 100) * size.height : 0;',
      '',
      '  return (',
      '    <View style={styles.container}>',
      '      <View style={styles.searchRow}>',
      '        <TextInput',
      '          style={styles.input}',
      '          placeholder="Neredesiniz?"',
      '          value={startQuery}',
      '          onChangeText={setStartQuery}',
      '        />',
      '        <TextInput',
      '          style={styles.input}',
      '          placeholder="Hedef Secin"',
      '          value={endQuery}',
      '          onChangeText={setEndQuery}',
      '        />',
      '      </View>',
      '      <View style={styles.quickRow}>',
      '        <Pressable onPress={() => {',
      '          const poi = findNearestPoi("WC", startNode);',
      '          if (poi) setEndChoice({ id: poi.linkedFirmId });',
      '        }}><Text style={styles.quickBtn}>WC</Text></Pressable>',
      '        <Pressable onPress={() => {',
      '          const poi = findNearestPoi("CAFE", startNode);',
      '          if (poi) setEndChoice({ id: poi.linkedFirmId });',
      '        }}><Text style={styles.quickBtn}>CAFE</Text></Pressable>',
      '        <Pressable onPress={() => {',
      '          const poi = findNearestPoi("EXIT", startNode);',
      '          if (poi) setEndChoice({ id: poi.linkedFirmId });',
      '        }}><Text style={styles.quickBtn}>CIKIS</Text></Pressable>',
      '      </View>',
      '      {(startQuery.length > 0 || endQuery.length > 0) && (',
      '        <FlatList',
      '          data={filterFirms(startQuery.length > 0 ? startQuery : endQuery)}',
      '          keyExtractor={(item) => item.id}',
      '          style={styles.list}',
      '          renderItem={({ item }) => (',
      '            <Pressable',
      '              onPress={() => {',
      '                if (startQuery.length > 0) {',
      '                  setStartChoice(item);',
      '                  setStartQuery("");',
      '                } else {',
      '                  setEndChoice(item);',
      '                  setEndQuery("");',
      '                }',
      '              }}',
      '            >',
      '              <Text style={styles.listItem}>{item.name} ({item.boothNumber})</Text>',
      '            </Pressable>',
      '          )}',
      '        />',
      '      )}',
      '      <View style={styles.mapWrap} onLayout={(e) => setSize(e.nativeEvent.layout)}>',
      '        <Image source={require("../assets/mapImage.png")} style={styles.map} resizeMode="contain" />',
      '        <Svg width={size.width} height={size.height} style={StyleSheet.absoluteFill}>',
      '          {startNode && endNode && (',
      '            <Line x1={sx} y1={sy} x2={ex} y2={ey} stroke="#ef4444" strokeWidth="3" />',
      '          )}',
      '          {startNode && <Circle cx={sx} cy={sy} r="6" fill="#3b82f6" />}',
      '          {endNode && <Circle cx={ex} cy={ey} r="6" fill="#ef4444" />}',
      '        </Svg>',
      '      </View>',
      '      {sharedFirms.length > 1 && (',
      '        <Pressable style={styles.sharedBtn} onPress={() => setSharedVisible(true)}>',
      '          <Text style={styles.sharedText}>Paylasilan Stant</Text>',
      '        </Pressable>',
      '      )}',
      '      <Modal visible={sharedVisible} transparent animationType="fade">',
      '        <Pressable style={styles.modalBackdrop} onPress={() => setSharedVisible(false)}>',
      '          <View style={styles.modalCard}>',
      '            <Text style={styles.modalTitle}>Paylasilan Stant</Text>',
      '            <FlatList',
      '              data={sharedFirms}',
      '              keyExtractor={(item) => item.id}',
      '              renderItem={({ item }) => (',
      '                <Text style={styles.modalItem}>{item.name} ({item.boothNumber})</Text>',
      '              )}',
      '            />',
      '          </View>',
      '        </Pressable>',
      '      </Modal>',
      '    </View>',
      '  );',
      '};',
      '',
      'const styles = StyleSheet.create({',
      '  container: { flex: 1, backgroundColor: "#fff" },',
      '  searchRow: { flexDirection: "row", gap: 8, padding: 12 },',
      '  input: { flex: 1, borderWidth: 1, borderColor: "#e2e8f0", padding: 8, borderRadius: 10 },',
      '  quickRow: { flexDirection: "row", gap: 8, paddingHorizontal: 12, paddingBottom: 8 },',
      '  quickBtn: { paddingHorizontal: 10, paddingVertical: 6, backgroundColor: "#e2e8f0", borderRadius: 8 },',
      '  list: { maxHeight: 140, paddingHorizontal: 12 },',
      '  listItem: { paddingVertical: 6, fontSize: 12 },',
      '  mapWrap: { flex: 1 },',
      '  map: { width: "100%", height: "100%" },',
      '  sharedBtn: { padding: 10, margin: 12, backgroundColor: "#f1f5f9", borderRadius: 10 },',
      '  sharedText: { fontSize: 12, fontWeight: "600" },',
      '  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: 20 },',
      '  modalCard: { backgroundColor: "#fff", borderRadius: 12, padding: 16, maxHeight: 320 },',
      '  modalTitle: { fontSize: 14, fontWeight: "700", marginBottom: 8 },',
      '  modalItem: { fontSize: 12, paddingVertical: 4 }',
      '});',
      ''
    ].join('\n');
  };

  const buildReactNativeReadme = () => {
    return [
      '# React Native Entegrasyon',
      '',
      '1) react_native/ klasorunu projenize kopyalayin.',
      '2) assets/mapImage.png dosyasini koruyun.',
      '3) OfflineKrokiView componentini kullanin.',
      '4) react-native-svg bagimligini ekleyin:',
      '   - npm install react-native-svg',
      '   - iOS icin pod install',
      '',
      'Navigasyon:',
      '- roadData.nodes/edges ile rota hesaplayin.',
      '- NAVIGATION.md icindeki ornek akisa bakin.',
      '',
      'Not: Ornek kod basit bir gosterimdir. Uygulamada zoom/pan ve rota cizimi ekleyebilirsiniz.'
    ].join('\n');
  };

  const buildFlutterSchema = () => {
    return {
      schema: 'flutter',
      fields: ['event_name', 'map_image', 'map_data', 'road_data', 'firms', 'pois', 'last_scan_results', 'last_scan_preview', 'navigation_meta']
    };
  };

  const buildReactNativeSchema = () => {
    return {
      schema: 'react_native',
      fields: ['eventName', 'mapImage', 'mapData', 'roadData', 'firms', 'pois', 'lastScanResults', 'lastScanPreview', 'navigationMeta']
    };
  };

  const createZipForTarget = async (target: 'data' | 'flutter' | 'react_native', timestamp: string) => {
    const zip = new JSZip();
    const zones = state.mapData.zones || [];
    const pois = state.mapData.nodes.filter(n => n.type === NodeType.POI || n.type === NodeType.GATE);
    const roadData = state.roadData || { nodes: [], edges: [], zones: [], roadStrokes: [] };

    const root = target === 'data' ? 'data_only/' : `${target}/`;
    const dataDir = `${root}data/`;
    const assetsDir = `${root}assets/`;
    const guideDir = `${root}guide/`;
    const scriptsDir = `${root}scripts/`;
    const schemasDir = `${root}schemas/`;

    if (target === 'flutter') {
      zip.file(`${dataDir}app_state.json`, JSON.stringify(state, null, 2));
      zip.file(`${dataDir}map_data.json`, JSON.stringify(state.mapData, null, 2));
      zip.file(`${dataDir}road_data.json`, JSON.stringify(roadData, null, 2));
      zip.file(`${dataDir}nodes.json`, JSON.stringify(state.mapData.nodes, null, 2));
      zip.file(`${dataDir}edges.json`, JSON.stringify(state.mapData.edges, null, 2));
      zip.file(`${dataDir}zones.json`, JSON.stringify(zones, null, 2));
      zip.file(`${dataDir}firms.json`, JSON.stringify(state.firms, null, 2));
      zip.file(`${dataDir}pois.json`, JSON.stringify(pois, null, 2));
      zip.file(`${dataDir}index.json`, JSON.stringify(buildFlutterIndex(pois), null, 2));
      zip.file(`${schemasDir}index.json`, JSON.stringify(buildFlutterSchema(), null, 2));
      zip.file(`${schemasDir}map_data.json`, JSON.stringify({ schema: 'map_data', fields: ['nodes', 'edges', 'zones'] }, null, 2));
      zip.file(`${schemasDir}road_data.json`, JSON.stringify({ schema: 'road_data', fields: ['nodes', 'edges', 'roadStrokes'] }, null, 2));
    } else if (target === 'react_native') {
      zip.file(`${dataDir}appState.json`, JSON.stringify(state, null, 2));
      zip.file(`${dataDir}mapData.json`, JSON.stringify(state.mapData, null, 2));
      zip.file(`${dataDir}roadData.json`, JSON.stringify(roadData, null, 2));
      zip.file(`${dataDir}nodes.json`, JSON.stringify(state.mapData.nodes, null, 2));
      zip.file(`${dataDir}edges.json`, JSON.stringify(state.mapData.edges, null, 2));
      zip.file(`${dataDir}zones.json`, JSON.stringify(zones, null, 2));
      zip.file(`${dataDir}firms.json`, JSON.stringify(state.firms, null, 2));
      zip.file(`${dataDir}pois.json`, JSON.stringify(pois, null, 2));
      zip.file(`${dataDir}index.json`, JSON.stringify(buildReactIndex(pois), null, 2));
      zip.file(`${schemasDir}index.json`, JSON.stringify(buildReactNativeSchema(), null, 2));
      zip.file(`${schemasDir}map_data.json`, JSON.stringify({ schema: 'mapData', fields: ['nodes', 'edges', 'zones'] }, null, 2));
      zip.file(`${schemasDir}road_data.json`, JSON.stringify({ schema: 'roadData', fields: ['nodes', 'edges', 'roadStrokes'] }, null, 2));
    } else {
      zip.file(`${dataDir}appState.json`, JSON.stringify(state, null, 2));
      zip.file(`${dataDir}mapData.json`, JSON.stringify(state.mapData, null, 2));
      zip.file(`${dataDir}roadData.json`, JSON.stringify(roadData, null, 2));
      zip.file(`${dataDir}nodes.json`, JSON.stringify(state.mapData.nodes, null, 2));
      zip.file(`${dataDir}edges.json`, JSON.stringify(state.mapData.edges, null, 2));
      zip.file(`${dataDir}zones.json`, JSON.stringify(zones, null, 2));
      zip.file(`${dataDir}firms.json`, JSON.stringify(state.firms, null, 2));
      zip.file(`${dataDir}pois.json`, JSON.stringify(pois, null, 2));
      zip.file(`${dataDir}index.json`, JSON.stringify(buildReactIndex(pois), null, 2));
      zip.file(`${schemasDir}index.json`, JSON.stringify(buildReactNativeSchema(), null, 2));
      zip.file(`${schemasDir}map_data.json`, JSON.stringify({ schema: 'mapData', fields: ['nodes', 'edges', 'zones'] }, null, 2));
      zip.file(`${schemasDir}road_data.json`, JSON.stringify({ schema: 'roadData', fields: ['nodes', 'edges', 'roadStrokes'] }, null, 2));
    }

    zip.file(`${root}manifest.json`, JSON.stringify(buildManifest(target), null, 2));
    zip.file(`${root}README.txt`, buildReadme(target));
    zip.file(`${guideDir}README.md`, buildGuide(target));
    zip.file(`${guideDir}FILES.md`, buildPackageMap(target));
    zip.file(`${guideDir}NAVIGATION.md`, buildNavigationGuide());
    zip.file(`${scriptsDir}load_data_react_native.ts`, buildReactNativeScript());
    zip.file(`${scriptsDir}load_data_flutter.dart`, buildFlutterScript());

    if (target === 'flutter') {
      zip.file(`${root}kit/lib/offline_kroki_view.dart`, buildFlutterWidget());
      zip.file(`${root}kit/pubspec_snippet.yaml`, buildFlutterPubspecSnippet());
    } else if (target === 'react_native') {
      zip.file(`${root}kit/OfflineKrokiView.tsx`, buildReactNativeView());
      zip.file(`${root}kit/README.md`, buildReactNativeReadme());
    }

    if (state.mapImage) {
      if (state.mapImage.startsWith('data:')) {
        const response = await fetch(state.mapImage);
        const blob = await response.blob();
        const ext = response.type.split('/')[1] || 'png';
        zip.file(`${assetsDir}mapImage.${ext}`, blob);
      } else {
        zip.file(`${assetsDir}mapImage.url.txt`, state.mapImage);
      }
    }

    const baseName = getSafeBaseName();
    const fileName = `${baseName}_${target}_kroki_${timestamp}.zip`;
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportBundles = async () => {
    if (!exportTargets.dataOnly && !exportTargets.flutter && !exportTargets.reactNative) return;
    setIsExporting(true);
    const timestamp = getTimestamp();
    try {
      if (exportTargets.dataOnly) {
        await createZipForTarget('data', timestamp);
      }
      if (exportTargets.flutter) {
        await createZipForTarget('flutter', timestamp);
      }
      if (exportTargets.reactNative) {
        await createZipForTarget('react_native', timestamp);
      }
      setIsExportModalOpen(false);
    } finally {
      setIsExporting(false);
    }
  };

  const handleLoadProject = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(String(event.target?.result || '')) as AppState;
        const normalized: AppState = {
          ...data,
          roadData: data.roadData
            ? { ...data.roadData, roadStrokes: data.roadData.roadStrokes || [] }
            : { nodes: [], edges: [], zones: [], roadStrokes: [] }
        };
        setState(normalized);
      } catch (err) {
        openUiModal(tr.alerts.projectLoadError, 'Proje Yukleme Hatasi');
        console.error(err);
      }
    };
    reader.readAsText(file);
  };

  const handleSaveEventName = () => {
    const trimmed = eventNameInput.trim();
    if (!trimmed) {
      openUiModal(tr.alerts.eventNameRequired, 'Eksik Bilgi');
      return;
    }
    setState(prev => ({ ...prev, currentEvent: trimmed }));
    setIsEventModalOpen(false);
  };

  const canOpenEditor = Boolean(state.mapImage && (state.firms.length > 0 || state.mapData.nodes.length > 0));
  const canOpenRoad = Boolean(state.mapImage);

  const tabs = [
    { id: 'admin', label: 'Veri & Kaynaklar', icon: LayoutDashboard },
    { id: 'editor', label: 'Harita Tasarımı', icon: MapIcon },
    { id: 'road', label: 'Yol Tasarımı', icon: Navigation },
    { id: 'simulator', label: 'Test & Simülasyon', icon: PlayCircle },
  ] as const;

  return (
    <div className="flex flex-col h-screen bg-slate-50 overflow-hidden font-sans">
      {isEventModalOpen && (
        <div className="fixed inset-0 bg-slate-900/80 z-[300] flex items-center justify-center p-6">
          <div className="bg-white rounded-[2rem] w-full max-w-xl p-10 shadow-2xl">
            <h2 className="text-2xl font-black text-slate-800 mb-4 uppercase">{tr.eventModal.title}</h2>
            <p className="text-sm text-slate-500 font-bold mb-6">
              Proje adi girebilir ya da mevcut proje dosyanizi yukleyebilirsiniz.
            </p>
            <input
              value={eventNameInput}
              onChange={(e) => setEventNameInput(e.target.value)}
              placeholder={tr.eventModal.placeholder}
              className="w-full px-5 py-4 rounded-2xl border-2 border-slate-100 text-sm font-bold mb-6"
            />
            <div className="flex flex-col gap-3">
              <button
                onClick={handleSaveEventName}
                className="w-full py-4 bg-blue-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest"
              >
                {tr.eventModal.cta}
              </button>
              <button
                onClick={() => projectInputRef.current?.click()}
                className="w-full py-4 bg-slate-900 text-white rounded-2xl font-black text-xs uppercase tracking-widest"
              >
                Projeyi Yukle
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Top Navigation Bar */}
      <header className="h-20 bg-slate-900 text-white px-8 flex items-center justify-between shadow-2xl z-50 shrink-0">
        <div className="flex items-center gap-8">
          <div className="flex items-center gap-3">
            <div className="bg-blue-600 p-2 rounded-xl shadow-lg shadow-blue-500/20">
              <Database size={24} />
            </div>
            <div className="leading-tight">
              <h1 className="text-lg font-black tracking-tight">IndoorNav <span className="text-blue-400">Pro</span></h1>
              <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">Admin Dashboard</p>
            </div>
          </div>

          <div className="h-8 w-px bg-slate-800 mx-2" />

          <nav className="flex gap-1 bg-slate-800/50 p-1.5 rounded-2xl">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    if (tab.id === 'editor' && !canOpenEditor) {
                      openUiModal(tr.alerts.editorGate, 'Yonlendirme');
                      return;
                    }
                    if (tab.id === 'road' && !canOpenRoad) {
                      openUiModal('Once harita yuklemelisiniz.', 'Yonlendirme');
                      return;
                    }
                    setActiveTab(tab.id);
                  }}
                  className={`flex items-center gap-2.5 px-6 py-2.5 rounded-xl transition-all duration-300 font-bold text-sm ${
                    isActive 
                    ? 'bg-blue-600 text-white shadow-xl shadow-blue-900/40' 
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/50'
                  }`}
                >
                  <Icon size={18} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-4">
          <input
            ref={projectInputRef}
            type="file"
            accept="application/json"
            onChange={handleLoadProject}
            className="hidden"
          />
          <button 
            onClick={() => projectInputRef.current?.click()}
            className="flex items-center gap-2 px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl font-black text-xs uppercase tracking-widest transition-all shadow-xl active:scale-95"
          >
            Projeyi Yukle
          </button>
          <button 
            onClick={downloadProject}
            className="flex items-center gap-2 px-5 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-xl font-black text-xs uppercase tracking-widest transition-all shadow-xl shadow-green-900/20 active:scale-95"
          >
            <Save size={16} />
            Projeyi Kaydet
          </button>
          <button
            onClick={() => setIsExportModalOpen(true)}
            className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-black text-xs uppercase tracking-widest transition-all shadow-xl shadow-blue-900/20 active:scale-95"
          >
            <Download size={16} />
            Mobil Veri Indir
          </button>
          
          <div className="h-8 w-px bg-slate-800" />
          <div className="hidden md:flex flex-col items-end">
            <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Etkinlik</span>
            <span className="text-sm font-bold text-slate-200">{state.currentEvent}</span>
          </div>
          <div className="h-8 w-px bg-slate-800" />
          <button className="p-2.5 rounded-xl bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700 transition-all">
            <Settings size={20} />
          </button>
        </div>
      </header>

      {isExportModalOpen && (
        <div className="fixed inset-0 bg-slate-900/80 z-[300] flex items-center justify-center p-6">
          <div className="bg-white rounded-[2rem] w-full max-w-lg p-8 shadow-2xl">
            <h3 className="text-lg font-black text-slate-800 uppercase mb-4">Mobil Veri Paketi</h3>
            <p className="text-xs text-slate-500 font-bold mb-6">
              Yalnizca veri veya mobil yapi paketlerini indirebilirsiniz.
            </p>
            <div className="space-y-4">
              <label className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-slate-100 bg-slate-50">
                <div>
                  <div className="text-xs font-black uppercase text-slate-700">Sadece Veri Indir</div>
                  <div className="text-[10px] font-bold text-slate-500 mt-1">Veri + Sema + Kilavuz</div>
                </div>
                <input
                  type="checkbox"
                  checked={exportTargets.dataOnly}
                  onChange={(e) => setExportTargets((prev) => ({ ...prev, dataOnly: e.target.checked }))}
                  className="w-5 h-5"
                />
              </label>
              <label className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-slate-100 bg-slate-50">
                <div>
                  <div className="text-xs font-black uppercase text-slate-700">Flutter Uyumlu Paket Indir</div>
                  <div className="text-[10px] font-bold text-slate-500 mt-1">Veri + Sema + Kilavuz + Mobil yapi</div>
                </div>
                <input
                  type="checkbox"
                  checked={exportTargets.flutter}
                  onChange={(e) => setExportTargets((prev) => ({ ...prev, flutter: e.target.checked }))}
                  className="w-5 h-5"
                />
              </label>
              <label className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-slate-100 bg-slate-50">
                <div>
                  <div className="text-xs font-black uppercase text-slate-700">React Native Uyumlu Paket Indir</div>
                  <div className="text-[10px] font-bold text-slate-500 mt-1">Veri + Sema + Kilavuz + Mobil yapi</div>
                </div>
                <input
                  type="checkbox"
                  checked={exportTargets.reactNative}
                  onChange={(e) => setExportTargets((prev) => ({ ...prev, reactNative: e.target.checked }))}
                  className="w-5 h-5"
                />
              </label>
            </div>
            <div className="flex gap-3 mt-8">
              <button
                onClick={() => setIsExportModalOpen(false)}
                className="flex-1 py-3 rounded-2xl text-xs font-black uppercase bg-slate-100 text-slate-700"
              >
                Iptal
              </button>
              <button
                onClick={handleExportBundles}
                disabled={isExporting || (!exportTargets.dataOnly && !exportTargets.flutter && !exportTargets.reactNative)}
                className="flex-1 py-3 rounded-2xl text-xs font-black uppercase bg-blue-600 text-white disabled:opacity-50"
              >
                {isExporting ? 'Hazirlaniyor...' : 'Indir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 overflow-hidden relative flex flex-col">
        {/* Sub-header Breadcrumb */}
        <div className="h-10 bg-white border-b border-slate-200 px-8 flex items-center shrink-0">
          <div className="flex items-center gap-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
            <span>Yönetim</span>
            <ChevronRight size={10} />
            <span className="text-blue-600">{tabs.find(t => t.id === activeTab)?.label}</span>
          </div>
        </div>

        <div className="flex-1 p-6 overflow-hidden relative">
          {scanStatus?.active && activeTab !== 'editor' && (
            <div className="absolute top-6 left-1/2 -translate-x-1/2 z-[220] bg-slate-900/90 backdrop-blur-xl border border-white/20 px-8 py-4 rounded-[2rem] shadow-2xl flex items-center gap-6">
              <div className="text-left">
                <p className="text-white text-xs font-black uppercase tracking-widest leading-none">Analiz arka planda devam ediyor</p>
                {scanStatus.nextName && (
                  <p className="text-blue-400 text-[10px] font-bold mt-1 uppercase italic tracking-tighter">Siradaki: {scanStatus.nextName}</p>
                )}
                {scanStatus.isPaused && (
                  <p className="text-amber-300 text-[10px] font-bold mt-1 uppercase tracking-tighter">Duraklatildi</p>
                )}
              </div>
              <div className="h-8 w-px bg-white/10" />
              <div className="flex gap-2">
                <button
                  onClick={() => scanControlsRef.current?.togglePause()}
                  className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-[10px] font-black uppercase"
                >
                  {scanStatus.isPaused ? 'Devam Et' : 'Duraklat'}
                </button>
                <button
                  onClick={() => scanControlsRef.current?.cancel()}
                  className="px-4 py-2 bg-red-600 text-white rounded-xl text-[10px] font-black uppercase shadow-lg hover:bg-red-700"
                >
                  Iptal Et
                </button>
              </div>
            </div>
          )}
          <div className={activeTab === 'admin' ? 'h-full overflow-y-auto' : 'hidden'}>
            <Suspense fallback={<div className="h-full flex items-center justify-center text-xs font-black uppercase text-slate-400">Yukleniyor...</div>}>
              <AdminDashboard
                state={state}
                onUpdateState={handleUpdateState}
                onResetProject={handleResetProject}
                canStartMapping={canOpenEditor}
                onStartMapping={() => setActiveTab('editor')}
              />
            </Suspense>
          </div>
          <div className={activeTab === 'editor' ? 'h-full' : 'hidden'}>
            <Suspense fallback={<div className="h-full flex items-center justify-center text-xs font-black uppercase text-slate-400">Yukleniyor...</div>}>
              <MapEditor
                state={state}
                onUpdateState={handleUpdateState}
                onScanStatusChange={setScanStatus}
                onScanControlsChange={(controls) => { scanControlsRef.current = controls; }}
                onNotify={openUiModal}
              />
            </Suspense>
          </div>
          <div className={activeTab === 'road' ? 'h-full' : 'hidden'}>
            <Suspense fallback={<div className="h-full flex items-center justify-center text-xs font-black uppercase text-slate-400">Yukleniyor...</div>}>
              <RoadDesigner
                state={state}
                onUpdateState={handleUpdateState}
              />
            </Suspense>
          </div>
          <div className={activeTab === 'simulator' ? 'h-full' : 'hidden'}>
            <Suspense fallback={<div className="h-full flex items-center justify-center text-xs font-black uppercase text-slate-400">Yukleniyor...</div>}>
              <MapSimulator state={state} />
            </Suspense>
          </div>
        </div>
      </main>
      {uiModal && (
        <div className="fixed inset-0 z-[320] bg-slate-900/70 flex items-center justify-center p-6" onClick={() => setUiModal(null)}>
          <div className="bg-white rounded-[2rem] w-full max-w-lg max-h-[86vh] shadow-2xl relative overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 px-8 pt-7 pb-4 border-b border-slate-100">
              <h3 className="text-lg font-black text-slate-800 uppercase">{uiModal.title}</h3>
              <button onClick={() => setUiModal(null)} className="p-2 rounded-full text-slate-300 hover:text-slate-500 shrink-0">
                <X size={18} />
              </button>
            </div>
            <div className="px-8 py-5 overflow-y-auto max-h-[52vh]">
              <p className="text-sm text-slate-600 font-bold leading-relaxed whitespace-pre-wrap break-words">{uiModal.message}</p>
            </div>
            <div className="px-8 py-5 border-t border-slate-100 flex justify-end bg-white">
              <button
                onClick={() => setUiModal(null)}
                className="px-6 py-3 bg-blue-600 text-white rounded-xl font-black text-xs uppercase tracking-widest"
              >
                Tamam
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
