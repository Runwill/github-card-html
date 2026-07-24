# 运维脚本速查

在 Windows 上可直接双击项目根目录的 `数据库维护.cmd`，或运行以下交互式菜单：

```powershell
npm run ops
```

脚本统一提供数据库备份和数据库恢复。恢复操作会使用 `--drop`，执行前必须输入 `RESTORE`。程序页内容不再经过本地 HTML 抽取或导入脚本；管理员从程序页按 `Shift+F8` 进入共享编辑器后直接保存到后端。

## 备份数据库

默认连接 `127.0.0.1:27017`，并在桌面 `mongoDB_backup` 下创建带时间戳的备份目录：

```powershell
npm run db:backup
```

如需指定服务器或备份位置，可直接调用脚本：

```powershell
.\scripts\database-maintenance.ps1 -Action Backup -MongoHost "127.0.0.1:27017" -BackupPath "D:\backup\mongo"
```

需要认证时，将 MongoDB URI 放入当前进程环境变量，避免写入仓库：

```powershell
$env:MONGODB_TOOLS_URI = "mongodb://user:password@host:27017/?authSource=admin"
npm run db:backup
```

## 恢复数据库

保留 `backend-project.users`，其余集合按备份恢复。

```powershell
.\scripts\database-maintenance.ps1 -Action Restore -BackupPath "D:\backup\mongo\20260720-120000"
```

直接运行 `npm run db:restore` 时，脚本会使用桌面旧格式备份，或选择 `mongoDB_backup` 下最新的时间戳目录。需要传 `-BackupPath`、`-DryRun` 或 `-Yes` 等参数时请直接调用 `.ps1`；npm 在 Windows 上不会可靠透传 PowerShell 风格参数。

## 后端运行

在后端项目目录执行：

```powershell
npm run dev
```

## 前端更新时间戳

用于刷新静态资源版本号：

```powershell
node .\scripts\bust-version.js
```
