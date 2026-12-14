import {
  addStockCount,
  deleteStockCount,
  fetchStockCount,
} from "@/api/stockCount";
import BarcodeScanner from "@/components/BarcodeScanner";
import NavMenu from "@/components/NavMenu";
import { useLogout } from "@/hooks/useLogout";
import { useProducts } from "@/hooks/useProducts";
import { useZebraScanner } from "@/hooks/useZebraScanner";
import useBarcodeStore from "@/store/useBarcodeStore";
import useStore from "@/store/useStore";
import { Product } from "@/types/product";
import { StockCountEntry, StockCountSummary } from "@/types/stockCount";
import { Redirect } from "expo-router";
import { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import tabStyles from "../../styles/tabStyles";

const USE_ZEBRA = Platform.OS === "android";
const MAX_RESULTS = 50;

const fmt = (value: number | null | undefined): string => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? String(Number(n.toFixed(2))) : "—";
};

const fmtTime = (iso: string): string => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// Digits plus one decimal separator; Icelandic keyboards give a comma.
const cleanQty = (text: string): string => {
  const t = text.replace(",", ".").replace(/[^0-9.]/g, "");
  const [int, ...rest] = t.split(".");
  return rest.length ? `${int}.${rest.join("")}` : int;
};

export default function StockCountTab() {
  const user = useStore((s) => s.user);
  const handleLogout = useLogout();
  const findProductId = useBarcodeStore((s) => s.findProductId);
  const { products, loading, error, load } = useProducts();

  const [query, setQuery] = useState("");
  const [scanOpen, setScanOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notFound, setNotFound] = useState<string | null>(null);

  const [summary, setSummary] = useState<StockCountSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const [qty, setQty] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const qtyInputRef = useRef<TextInput>(null);
  // Ignore answers for a product the user has already scanned past.
  const activeIdRef = useRef<string | null>(null);

  const productById = useMemo(
    () => new Map(products.map((p) => [p.product_id, p])),
    [products],
  );
  const selected = selectedId ? (productById.get(selectedId) ?? null) : null;

  const results = useMemo((): Product[] => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.product_id.toLowerCase().includes(q) ||
          (p.barcode ?? "").toLowerCase().includes(q),
      )
      .slice(0, MAX_RESULTS);
  }, [products, query]);

  const loadSummary = async (productId: string) => {
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const s = await fetchStockCount(productId);
      if (activeIdRef.current === productId) setSummary(s);
    } catch (e) {
      if (activeIdRef.current === productId)
        setSummaryError(e instanceof Error ? e.message : String(e));
    } finally {
      if (activeIdRef.current === productId) setSummaryLoading(false);
    }
  };

  const select = (product: Product) => {
    activeIdRef.current = product.product_id;
    setSelectedId(product.product_id);
    setNotFound(null);
    setQuery("");
    setQty("");
    setSummary(null);
    setSavedMsg(null);
    loadSummary(product.product_id);
    // Straight to the number so the counter can type it right away.
    setTimeout(() => qtyInputRef.current?.focus(), 150);
  };

  // Same resolution order as picking: app barcode mapping → ERP barcode →
  // the scanned text is itself a product number.
  const handleScanned = (code: string) => {
    setScanOpen(false);
    const data = code.trim();
    const mappedId = findProductId(data);
    const product =
      (mappedId ? productById.get(mappedId) : undefined) ??
      products.find((p) => p.barcode === data) ??
      productById.get(data);

    if (product) {
      select(product);
    } else {
      activeIdRef.current = null;
      setSelectedId(null);
      setSummary(null);
      setNotFound(data);
      setQuery("");
      Keyboard.dismiss();
    }
  };

  useZebraScanner(!loading && products.length > 0 && !saving, handleScanned);

  const save = async () => {
    if (!selected) return;
    const n = Number(qty);
    if (!qty || !Number.isFinite(n) || n <= 0) {
      Alert.alert("Ógilt magn", "Sláðu inn magn sem er stærra en 0.");
      return;
    }
    setSaving(true);
    try {
      const s = await addStockCount(user.username, selected.product_id, n);
      if (activeIdRef.current === selected.product_id) {
        setSummary(s);
        setQty("");
        setSavedMsg(`Skráð: ${fmt(n)} ${selected.unit ?? ""}`.trim());
        Keyboard.dismiss();
      }
    } catch (e) {
      Alert.alert(
        "Ekki tókst að skrá",
        e instanceof Error ? e.message : String(e),
      );
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = (entry: StockCountEntry) => {
    Alert.alert(
      "Eyða talningu?",
      `${fmt(entry.quantity)} — ${entry.staff_name} (${fmtTime(entry.created_at)})`,
      [
        { text: "Hætta", style: "cancel" },
        {
          text: "Eyða",
          style: "destructive",
          onPress: async () => {
            try {
              const s = await deleteStockCount(entry.id);
              if (activeIdRef.current === s.product_id) {
                setSummary(s);
                setSavedMsg(null);
              }
            } catch (e) {
              Alert.alert(
                "Ekki tókst að eyða",
                e instanceof Error ? e.message : String(e),
              );
            }
          },
        },
      ],
    );
  };

  if (!user.username) return <Redirect href="/login" />;

  const renderResult = ({ item }: { item: Product }) => (
    <Pressable style={tabStyles.card} onPress={() => select(item)}>
      <View style={tabStyles.cardInfo}>
        <Text style={tabStyles.productName}>
          {item.name || item.product_id}
        </Text>
        <Text style={tabStyles.productMeta}>{item.product_id}</Text>
      </View>
    </Pressable>
  );

  const renderCountCard = (p: Product) => (
    <View style={styles.card}>
      <Text style={styles.name}>{p.name || p.product_id}</Text>
      <Text style={styles.code}>{p.product_id}</Text>
      <Text style={styles.quantity}>Skráð á lager: {p.total_quantity}</Text>

      {savedMsg && (
        <View style={styles.savedBox}>
          <Text style={styles.savedText}>✓ {savedMsg}</Text>
        </View>
      )}

      <View style={styles.qtyRow}>
        <TextInput
          ref={qtyInputRef}
          style={styles.qtyInput}
          value={qty}
          onChangeText={(t) => {
            setQty(cleanQty(t));
            setSavedMsg(null);
          }}
          placeholder="Magn"
          placeholderTextColor="#bbb"
          keyboardType="decimal-pad"
          returnKeyType="done"
          onSubmitEditing={save}
          selectTextOnFocus
          editable={!saving}
        />
        <Pressable
          style={[
            styles.saveButton,
            (saving || !qty) && styles.saveButtonDisabled,
          ]}
          onPress={save}
          disabled={saving || !qty}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.saveButtonText}>Skrá</Text>
          )}
        </Pressable>
      </View>

      <View style={styles.totalBox}>
        <Text style={styles.totalLabel}>Samtals talið</Text>
        {summaryLoading && !summary ? (
          <ActivityIndicator color="#208AEF" />
        ) : (
          <Text style={styles.totalValue}>
            {summary ? fmt(summary.counted) : "—"} {p.unit ?? ""}
          </Text>
        )}
      </View>

      {summaryError && (
        <Pressable onPress={() => loadSummary(p.product_id)}>
          <Text style={tabStyles.errorText}>
            {summaryError} — ýttu til að reyna aftur
          </Text>
        </Pressable>
      )}

      {summary && summary.entries.length > 0 && (
        <View>
          <Text style={styles.entriesTitle}>Talningar</Text>
          {summary.entries.map((e, i) => {
            const own = e.staff_name === user.username;
            return (
              <View
                key={e.id}
                style={[
                  styles.entryRow,
                  i === summary.entries.length - 1 && styles.entryRowLast,
                ]}
              >
                <Text style={styles.entryMeta}>
                  {fmtTime(e.created_at)} · {e.staff_name}
                </Text>
                <Text style={styles.entryQty}>{fmt(e.quantity)}</Text>
                {own ? (
                  <Pressable
                    style={styles.deleteButton}
                    onPress={() => confirmDelete(e)}
                    hitSlop={8}
                  >
                    <Text style={styles.deleteText}>✕</Text>
                  </Pressable>
                ) : (
                  <View style={styles.deleteButton} />
                )}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );

  const renderBody = () => {
    if (loading) {
      return (
        <View style={tabStyles.centered}>
          <ActivityIndicator size="large" color="#208AEF" />
        </View>
      );
    }
    if (error) {
      return (
        <View style={tabStyles.centered}>
          <Text style={tabStyles.errorText}>{error}</Text>
          <Pressable style={tabStyles.retryButton} onPress={() => load()}>
            <Text style={tabStyles.retryText}>Retry</Text>
          </Pressable>
        </View>
      );
    }
    if (query.trim()) {
      return (
        <FlatList
          data={results}
          keyExtractor={(item) => item.product_id}
          renderItem={renderResult}
          contentContainerStyle={tabStyles.list}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <View style={tabStyles.centered}>
              <Text style={tabStyles.emptyText}>
                Engar niðurstöður passa við leitina þína.
              </Text>
            </View>
          }
        />
      );
    }
    return (
      <ScrollView
        contentContainerStyle={tabStyles.list}
        keyboardShouldPersistTaps="handled"
      >
        {notFound !== null && (
          <View style={styles.notFoundBox}>
            <Text style={styles.notFoundTitle}>Óþekkt strikamerki</Text>
            <Text style={styles.notFoundCode}>{notFound}</Text>
            <Text style={styles.notFoundHint}>
              Leitaðu að vörunni eftir nafni eða vörukóða hér fyrir ofan.
            </Text>
          </View>
        )}
        {selected ? (
          renderCountCard(selected)
        ) : notFound === null ? (
          <View style={tabStyles.centered}>
            <Text style={styles.emptyIcon}>⊙</Text>
            <Text style={tabStyles.emptyText}>
              Skannaðu vöru til að telja hana
            </Text>
          </View>
        ) : null}
      </ScrollView>
    );
  };

  return (
    <SafeAreaView style={tabStyles.container}>
      <View style={tabStyles.header}>
        <View>
          <Text style={tabStyles.headerTitle}>Vörutalning</Text>
          <Text style={tabStyles.headerSub}>{user.username}</Text>
        </View>
        <NavMenu onLogout={handleLogout} />
      </View>

      <View style={[tabStyles.searchRow, styles.searchRow]}>
        <TextInput
          style={[tabStyles.searchInput, styles.searchInput]}
          placeholder="Leita eftir nafni eða vörukóða"
          placeholderTextColor="#bbb"
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          clearButtonMode="while-editing"
        />
        {!USE_ZEBRA && (
          <Pressable
            style={styles.scanButton}
            onPress={() => setScanOpen(true)}
          >
            <Text style={styles.scanButtonText}>Skanna</Text>
          </Pressable>
        )}
      </View>

      {renderBody()}

      {!USE_ZEBRA && (
        <BarcodeScanner
          visible={scanOpen}
          onClose={() => setScanOpen(false)}
          onScanned={handleScanned}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  searchInput: {
    flex: 1,
  },
  scanButton: {
    backgroundColor: "#208AEF",
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
  },
  scanButtonText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "600",
  },
  emptyIcon: {
    fontSize: 48,
    color: "#ccc",
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2DAD3",
    padding: 16,
    gap: 12,
    elevation: 1,
  },
  name: {
    fontSize: 22,
    fontWeight: "700",
    color: "#1a1a1a",
  },
  code: {
    fontSize: 14,
    color: "#888",
    marginTop: -8,
  },
  quantity: {
    fontSize: 14,
    fontWeight: "500",
    color: "#1a1a1a",
    marginTop: -8,
  },
  savedBox: {
    backgroundColor: "#F0FFF4",
    borderColor: "#C6F6D5",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    alignItems: "center",
  },
  savedText: {
    color: "#27AE60",
    fontSize: 16,
    fontWeight: "700",
  },
  qtyRow: {
    flexDirection: "row",
    gap: 10,
  },
  qtyInput: {
    flex: 1,
    backgroundColor: "#F7F5F2",
    borderWidth: 1,
    borderColor: "#E2DAD3",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 24,
    fontWeight: "700",
    color: "#1a1a1a",
    textAlign: "center",
  },
  saveButton: {
    backgroundColor: "#208AEF",
    borderRadius: 10,
    paddingHorizontal: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  saveButtonDisabled: {
    opacity: 0.5,
  },
  saveButtonText: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "700",
  },
  totalBox: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#BEE3F8",
    backgroundColor: "#EBF5FF",
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  totalLabel: {
    fontSize: 14,
    color: "#888",
  },
  totalValue: {
    fontSize: 24,
    fontWeight: "700",
    color: "#208AEF",
  },
  entriesTitle: {
    fontSize: 13,
    color: "#888",
    fontWeight: "600",
    marginBottom: 4,
  },
  entryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#EDE8E2",
  },
  entryRowLast: {
    borderBottomWidth: 0,
  },
  entryMeta: {
    flex: 1,
    fontSize: 14,
    color: "#888",
  },
  entryQty: {
    fontSize: 16,
    fontWeight: "600",
    color: "#1a1a1a",
  },
  deleteButton: {
    width: 28,
    alignItems: "center",
  },
  deleteText: {
    color: "#C0392B",
    fontSize: 16,
    fontWeight: "700",
  },
  notFoundBox: {
    backgroundColor: "#FDECEA",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#F5C6CB",
    padding: 16,
    gap: 4,
    alignItems: "center",
  },
  notFoundTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#C0392B",
  },
  notFoundCode: {
    fontSize: 15,
    color: "#1a1a1a",
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  },
  notFoundHint: {
    fontSize: 13,
    color: "#888",
    textAlign: "center",
  },
});
