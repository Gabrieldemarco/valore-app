INSERT INTO tenant_permissions (tenant_id, feature_code, enabled, limit_value)
SELECT tenants.id, plan_features.feature_code, plan_features.enabled, plan_features.limit_value
FROM tenants
JOIN plan_feature_permissions AS plan_features
  ON plan_features.plan_name = tenants.plan
 AND plan_features.feature_code = 'pos_basic'
WHERE tenants.plan IN ('free', 'basico')
ON CONFLICT (tenant_id, feature_code) DO NOTHING;
