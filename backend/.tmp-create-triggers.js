const sql = require('mssql');
const fs = require('fs');
const cfg = JSON.parse(fs.readFileSync('config.json', 'utf8'));

const batches = [
  `IF OBJECT_ID(N'dbo.数据变更事件', N'U') IS NULL
  BEGIN
    CREATE TABLE [dbo].[数据变更事件] (
      [ID] bigint IDENTITY(1,1) PRIMARY KEY,
      [表名] nvarchar(200) NOT NULL,
      [操作类型] nvarchar(20) NOT NULL,
      [主键值] nvarchar(200) NULL,
      [变更时间] datetime NOT NULL DEFAULT GETDATE(),
      [已消费] bit NOT NULL DEFAULT 0
    );
    CREATE INDEX IX_数据变更事件_已消费_ID ON [dbo].[数据变更事件]([已消费], [ID]);
  END;`,
  `IF OBJECT_ID(N'dbo.TR_商品流量检测_变更', N'TR') IS NOT NULL DROP TRIGGER [dbo].[TR_商品流量检测_变更];`,
  `CREATE TRIGGER [dbo].[TR_商品流量检测_变更]
  ON [dbo].[商品流量检测] AFTER INSERT, UPDATE AS
  BEGIN SET NOCOUNT ON;
    INSERT INTO [dbo].[数据变更事件]([表名],[操作类型],[主键值])
    SELECT N'商品流量检测', CASE WHEN EXISTS(SELECT 1 FROM deleted) THEN N'UPDATE' ELSE N'INSERT' END, CAST(i.ID AS nvarchar(200)) FROM inserted i;
  END;`,
  `IF OBJECT_ID(N'dbo.TR_处理事件_变更', N'TR') IS NOT NULL DROP TRIGGER [dbo].[TR_处理事件_变更];`,
  `CREATE TRIGGER [dbo].[TR_处理事件_变更]
  ON [dbo].[处理事件] AFTER INSERT, UPDATE, DELETE AS
  BEGIN SET NOCOUNT ON;
    IF EXISTS(SELECT 1 FROM inserted)
      INSERT INTO [dbo].[数据变更事件]([表名],[操作类型],[主键值])
      SELECT N'处理事件', CASE WHEN EXISTS(SELECT 1 FROM deleted) THEN N'UPDATE' ELSE N'INSERT' END, CAST(i.ID AS nvarchar(200)) FROM inserted i;
    ELSE IF EXISTS(SELECT 1 FROM deleted)
      INSERT INTO [dbo].[数据变更事件]([表名],[操作类型],[主键值])
      SELECT N'处理事件', N'DELETE', CAST(d.ID AS nvarchar(200)) FROM deleted d;
  END;`,
  `IF OBJECT_ID(N'dbo.TR_自动化电脑列表_变更', N'TR') IS NOT NULL DROP TRIGGER [dbo].[TR_自动化电脑列表_变更];`,
  `CREATE TRIGGER [dbo].[TR_自动化电脑列表_变更]
  ON [dbo].[自动化电脑列表] AFTER INSERT, UPDATE, DELETE AS
  BEGIN SET NOCOUNT ON;
    IF EXISTS(SELECT 1 FROM inserted)
      INSERT INTO [dbo].[数据变更事件]([表名],[操作类型],[主键值])
      SELECT N'自动化电脑列表', CASE WHEN EXISTS(SELECT 1 FROM deleted) THEN N'UPDATE' ELSE N'INSERT' END, CAST(i.ID AS nvarchar(200)) FROM inserted i;
    ELSE IF EXISTS(SELECT 1 FROM deleted)
      INSERT INTO [dbo].[数据变更事件]([表名],[操作类型],[主键值])
      SELECT N'自动化电脑列表', N'DELETE', CAST(d.ID AS nvarchar(200)) FROM deleted d;
  END;`,
  `IF OBJECT_ID(N'dbo.TR_自动化店铺列表_变更', N'TR') IS NOT NULL DROP TRIGGER [dbo].[TR_自动化店铺列表_变更];`,
  `CREATE TRIGGER [dbo].[TR_自动化店铺列表_变更]
  ON [dbo].[自动化店铺列表] AFTER INSERT, UPDATE, DELETE AS
  BEGIN SET NOCOUNT ON;
    IF EXISTS(SELECT 1 FROM inserted)
      INSERT INTO [dbo].[数据变更事件]([表名],[操作类型],[主键值])
      SELECT N'自动化店铺列表', CASE WHEN EXISTS(SELECT 1 FROM deleted) THEN N'UPDATE' ELSE N'INSERT' END, CAST(i.ID AS nvarchar(200)) FROM inserted i;
    ELSE IF EXISTS(SELECT 1 FROM deleted)
      INSERT INTO [dbo].[数据变更事件]([表名],[操作类型],[主键值])
      SELECT N'自动化店铺列表', N'DELETE', CAST(d.ID AS nvarchar(200)) FROM deleted d;
  END;`,
  `IF OBJECT_ID(N'dbo.TR_商品列表_变更', N'TR') IS NOT NULL DROP TRIGGER [dbo].[TR_商品列表_变更];`,
  `CREATE TRIGGER [dbo].[TR_商品列表_变更]
  ON [dbo].[商品列表] AFTER INSERT, UPDATE, DELETE AS
  BEGIN SET NOCOUNT ON;
    IF EXISTS(SELECT 1 FROM inserted)
      INSERT INTO [dbo].[数据变更事件]([表名],[操作类型],[主键值])
      SELECT N'商品列表', CASE WHEN EXISTS(SELECT 1 FROM deleted) THEN N'UPDATE' ELSE N'INSERT' END, CAST(i.ID AS nvarchar(200)) FROM inserted i;
    ELSE IF EXISTS(SELECT 1 FROM deleted)
      INSERT INTO [dbo].[数据变更事件]([表名],[操作类型],[主键值])
      SELECT N'商品列表', N'DELETE', CAST(d.ID AS nvarchar(200)) FROM deleted d;
  END;`,
  `IF OBJECT_ID(N'dbo.product_json_store', N'U') IS NOT NULL AND OBJECT_ID(N'dbo.TR_product_json_store_变更', N'TR') IS NOT NULL DROP TRIGGER [dbo].[TR_product_json_store_变更];`,
];

(async () => {
  const pool = await sql.connect({
    server: cfg['db.host'],
    port: parseInt(cfg['db.port'], 10),
    database: cfg['db.database'],
    user: cfg['db.username'],
    password: cfg['db.password'],
    options: { encrypt: false, trustServerCertificate: true }
  });
  for (let i = 0; i < batches.length; i++) {
    try { await pool.request().batch(batches[i]); console.log('Batch ' + (i+1) + ' OK'); }
    catch (err) { console.error('Batch ' + (i+1) + ' ERROR:', err.message); }
  }
  try {
    const chk = await pool.request().query("SELECT OBJECT_ID(N'dbo.product_json_store', N'U') AS tid");
    if (chk.recordset[0].tid) {
      await pool.request().batch(`CREATE TRIGGER [dbo].[TR_product_json_store_变更] ON [dbo].[product_json_store] AFTER INSERT, UPDATE, DELETE AS
      BEGIN SET NOCOUNT ON;
        IF EXISTS(SELECT 1 FROM inserted)
          INSERT INTO [dbo].[数据变更事件]([表名],[操作类型],[主键值])
          SELECT N'product_json_store', CASE WHEN EXISTS(SELECT 1 FROM deleted) THEN N'UPDATE' ELSE N'INSERT' END, CAST(i.id AS nvarchar(200)) FROM inserted i;
        ELSE IF EXISTS(SELECT 1 FROM deleted)
          INSERT INTO [dbo].[数据变更事件]([表名],[操作类型],[主键值])
          SELECT N'product_json_store', N'DELETE', CAST(d.id AS nvarchar(200)) FROM deleted d;
      END;`);
      console.log('product_json_store trigger OK');
    } else { console.log('product_json_store table not found'); }
  } catch (err) { console.error('pjs trigger ERROR:', err.message); }
  const v1 = await pool.request().query("SELECT name FROM sys.tables WHERE name = N'数据变更事件'");
  const v2 = await pool.request().query("SELECT name FROM sys.triggers WHERE name LIKE N'TR_%' ORDER BY name");
  console.log('Table:', v1.recordset.length > 0);
  console.log('Triggers:', v2.recordset.map(r => r.name));
  await pool.close();
})().catch(err => { console.error(err); process.exit(1); });
