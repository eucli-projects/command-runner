package cli

import (
	"os"
	"strconv"
	"strings"

	"fast-window-command-runner-cli/internal/client"
	"fast-window-command-runner-cli/internal/config"
)

// newClient 按 --config > COMMAND_RUNNER_CLI_CONFIG > 默认路径读取配置，
// 再按 CLI 参数 > 环境变量 > 配置文件 > 默认值 叠加后构造 API 客户端。
func (a *App) newClient(opts globalOptions) (*client.Client, error) {
	path, err := config.ResolvePath(opts.configPath)
	if err != nil {
		return nil, err
	}
	cfg, err := config.Load(path)
	if err != nil {
		return nil, err
	}
	if envHost := strings.TrimSpace(os.Getenv(config.EnvHost)); envHost != "" {
		cfg.Host = envHost
	}
	if envPort := strings.TrimSpace(os.Getenv(config.EnvPort)); envPort != "" {
		parsed, err := strconv.Atoi(envPort)
		if err != nil {
			return nil, usageErrorf("环境变量 %s 需要整数: %s", config.EnvPort, envPort)
		}
		if err := config.ValidatePort(parsed); err != nil {
			return nil, usageErrorf("环境变量 %s 无效: %v", config.EnvPort, err)
		}
		cfg.Port = parsed
	}
	if envKey := strings.TrimSpace(os.Getenv(config.EnvAPIKey)); envKey != "" {
		cfg.APIKey = envKey
	}
	if opts.hostSet {
		cfg.Host = opts.host
	}
	if opts.portSet {
		cfg.Port = opts.port
	}
	if opts.keySet {
		cfg.APIKey = opts.key
	}
	cfg.Normalize()

	if cfg.APIKey == "" {
		return nil, usageErrorf("尚未配置访问 Key，请先运行: command-runner-cli config set --port <%d> --key <apiKey>", cfg.Port)
	}
	if err := config.ValidatePort(cfg.Port); err != nil {
		return nil, usageErrorf("%v", err)
	}
	api, err := client.New(cfg.Host, cfg.Port, cfg.APIKey)
	if err != nil {
		return nil, err
	}
	return api, nil
}
