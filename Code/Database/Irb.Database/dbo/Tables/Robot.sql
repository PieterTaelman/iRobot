CREATE TABLE [dbo].[Robot]
(
    [Id]                     UNIQUEIDENTIFIER   NOT NULL,
    [Name]                   NVARCHAR(100)      NOT NULL,
    [ApiKeyHash]             NVARCHAR(64)       NOT NULL,
    [FirmwareVersion]        NVARCHAR(50)       NULL,
    [LastSeenAt]             DATETIMEOFFSET(7)  NULL,
    [ActiveMapId]            UNIQUEIDENTIFIER   NULL,
    [DirectHost]             NVARCHAR(255)      NULL,
    [MaxDriveSpeedMmPerSec]  INT                NOT NULL CONSTRAINT [DF_Robot_MaxDriveSpeedMmPerSec] DEFAULT (250),
    [MaxRecordSpeedMmPerSec] INT                NOT NULL CONSTRAINT [DF_Robot_MaxRecordSpeedMmPerSec] DEFAULT (150),
    [CreatedAt]              DATETIMEOFFSET(7)  NOT NULL,
    [CreatedBy]              NVARCHAR(100)      NOT NULL,
    [ModifiedAt]             DATETIMEOFFSET(7)  NULL,
    [ModifiedBy]             NVARCHAR(100)      NULL,
    [RowVersion]             ROWVERSION         NOT NULL,
    CONSTRAINT [PK_Robot] PRIMARY KEY CLUSTERED ([Id] ASC)
);
GO

CREATE INDEX [IX_Robot_Name] ON [dbo].[Robot] ([Name] ASC);
GO
