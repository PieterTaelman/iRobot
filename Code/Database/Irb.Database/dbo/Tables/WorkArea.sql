CREATE TABLE [dbo].[WorkArea]
(
    [Id]             UNIQUEIDENTIFIER  NOT NULL,
    [MapId]          UNIQUEIDENTIFIER  NOT NULL,
    [Name]           NVARCHAR(100)     NOT NULL,
    [PolygonJson]    NVARCHAR(MAX)     NOT NULL,
    [Source]         NVARCHAR(20)      NOT NULL,
    [CleanByDefault] BIT               NOT NULL CONSTRAINT [DF_WorkArea_CleanByDefault] DEFAULT (1),
    [CreatedAt]      DATETIMEOFFSET(7) NOT NULL,
    [CreatedBy]      NVARCHAR(100)     NOT NULL,
    [ModifiedAt]     DATETIMEOFFSET(7) NULL,
    [ModifiedBy]     NVARCHAR(100)     NULL,
    [RowVersion]     ROWVERSION        NOT NULL,
    CONSTRAINT [PK_WorkArea] PRIMARY KEY CLUSTERED ([Id] ASC),
    CONSTRAINT [FK_WorkArea_Map] FOREIGN KEY ([MapId]) REFERENCES [dbo].[Map] ([Id]) ON DELETE CASCADE
);
GO

CREATE INDEX [IX_WorkArea_MapId] ON [dbo].[WorkArea] ([MapId] ASC);
GO
