CREATE TABLE [dbo].[NoGoZone]
(
    [Id]          UNIQUEIDENTIFIER  NOT NULL,
    [MapId]       UNIQUEIDENTIFIER  NOT NULL,
    [Name]        NVARCHAR(100)     NOT NULL,
    [PolygonJson] NVARCHAR(MAX)     NOT NULL,
    [Source]      NVARCHAR(20)      NOT NULL,
    [CreatedAt]   DATETIMEOFFSET(7) NOT NULL,
    [CreatedBy]   NVARCHAR(100)     NOT NULL,
    [ModifiedAt]  DATETIMEOFFSET(7) NULL,
    [ModifiedBy]  NVARCHAR(100)     NULL,
    [RowVersion]  ROWVERSION        NOT NULL,
    CONSTRAINT [PK_NoGoZone] PRIMARY KEY CLUSTERED ([Id] ASC),
    CONSTRAINT [FK_NoGoZone_Map] FOREIGN KEY ([MapId]) REFERENCES [dbo].[Map] ([Id]) ON DELETE CASCADE
);
GO

CREATE INDEX [IX_NoGoZone_MapId] ON [dbo].[NoGoZone] ([MapId] ASC);
GO
