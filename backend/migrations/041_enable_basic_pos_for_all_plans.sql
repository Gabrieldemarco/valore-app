INSERT INTO plan_feature_permissions (plan_name, feature_code, enabled, limit_value)
VALUES
  ('free', 'pos_basic', true, NULL),
  ('basico', 'pos_basic', true, NULL)
ON CONFLICT (plan_name, feature_code) DO UPDATE
SET enabled = EXCLUDED.enabled,
    limit_value = EXCLUDED.limit_value;

INSERT INTO tenant_permissions (tenant_id, feature_code, enabled, limit_value, subscription_id)
SELECT tenants.id, 'pos_basic', true, NULL, subscriptions.id
FROM tenants
LEFT JOIN LATERAL (
  SELECT id
  FROM subscriptions
  WHERE tenant_id = tenants.id AND status = 'active'
  ORDER BY starts_at DESC
  LIMIT 1
) AS subscriptions ON true
WHERE tenants.plan IN ('free', 'basico')
ON CONFLICT (tenant_id, feature_code) DO UPDATE
SET enabled = true,
    limit_value = NULL,
    subscription_id = COALESCE(EXCLUDED.subscription_id, tenant_permissions.subscription_id),
    updated_at = CURRENT_TIMESTAMP;
