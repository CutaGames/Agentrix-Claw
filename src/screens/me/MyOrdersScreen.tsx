import React from 'react';
import { View, Text, StyleSheet, FlatList, ActivityIndicator } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../services/api';
import { useI18n } from '../../stores/i18nStore';
import { colors } from '../../theme/colors';
import { themedStyles } from '../../theme/useTheme';

const STATUS_COLOR: Record<string, string> = {
  completed: colors.success,
  pending: colors.warning,
  failed: colors.error,
  processing: colors.info,
};

const STATUS_WORDS: Record<string, { en: string; zh: string }> = {
  completed: { en: 'Completed', zh: '已完成' },
  pending: { en: 'Pending', zh: '待处理' },
  failed: { en: 'Failed', zh: '失败' },
  processing: { en: 'Processing', zh: '处理中' },
};

export function MyOrdersScreen() {
  const { t } = useI18n();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['my-orders'],
    queryFn: () => apiFetch<any>('/user/orders'),
  });
  const list = data?.items || data?.data || data;
  const orders = Array.isArray(list) ? list : [];

  return (
    <View style={styles.container}>
      {isLoading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(o: any) => o.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {isError
                ? t({ en: 'Could not load your orders just now.', zh: '暂时读不到你的订单。' })
                : t({ en: 'No orders yet.', zh: '还没有订单。' })}
            </Text>
          }
          renderItem={({ item: order }: { item: any }) => (
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.orderId}>#{order.id?.slice(-8)}</Text>
                <Text style={styles.orderItem}>{order.skillName || order.item?.name || t({ en: 'Order', zh: '订单' })}</Text>
              </View>
              <View style={styles.orderRight}>
                <Text style={[styles.orderStatus, { color: STATUS_COLOR[order.status] || colors.textMuted }]}>
                  {STATUS_WORDS[order.status] ? t(STATUS_WORDS[order.status]) : order.status}
                </Text>
                <Text style={styles.orderAmount}>{order.amount ? `$${order.amount}` : '—'}</Text>
              </View>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgPrimary },
  list: { padding: 16, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bgCard, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: colors.border },
  orderId: { fontSize: 11, color: colors.textMuted, fontFamily: 'monospace' },
  orderItem: { fontSize: 14, fontWeight: '700', color: colors.textPrimary, marginTop: 2 },
  orderRight: { alignItems: 'flex-end', gap: 4 },
  orderStatus: { fontSize: 12, fontWeight: '600', textTransform: 'capitalize' },
  orderAmount: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  empty: { textAlign: 'center', color: colors.textMuted, fontSize: 14, marginTop: 40 },
}));
