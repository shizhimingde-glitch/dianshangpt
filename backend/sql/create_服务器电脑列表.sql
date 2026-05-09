IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='服务器电脑列表' AND xtype='U')
BEGIN
    CREATE TABLE [dbo].[服务器电脑列表] (
        [ID] BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        [电脑名称] NVARCHAR(500) NOT NULL,
        [备注] NVARCHAR(500) NULL,
        [远程IP] NVARCHAR(100) NULL,
        [远程端口] INT NULL,
        [远程用户名] NVARCHAR(200) NULL,
        [远程密码密文] NVARCHAR(1000) NULL,
        [远控协议] NVARCHAR(50) NULL,
        [启用远控] BIT NULL,
        [远控备注] NVARCHAR(500) NULL,
        [FGC_Creator] NVARCHAR(500) NULL,
        [FGC_CreateDate] DATETIME NULL,
        [FGC_LastModifier] NVARCHAR(500) NULL,
        [FGC_LastModifyDate] DATETIME NULL
    );
END
GO

-- 可选: 创建常用索引（按需启用）
-- CREATE INDEX IX_服务器电脑列表_电脑名称 ON [dbo].[服务器电脑列表]([电脑名称]);
