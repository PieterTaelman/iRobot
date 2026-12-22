CREATE TABLE [dbo].[Channel]
(
    [Id]           UNIQUEIDENTIFIER  NOT NULL,
    [MapId]        UNIQUEIDENTIFIER  NOT NULL,
    [Name]         NVARCHAR(100)     NOT NULL,
    [PolylineJson] NVARCHAR(MAX)     NOT NULL,
    [WidthMm]      INT               NOT NULL CONSTRAINT [DF_Channel_WidthMm] DEFAULT (400),
    [CreatedAt]    DATETIMEOFFSET(7) NOT NULL,
    [CreatedBy]    NVARCHAR(100)     NOT NULL,
    [ModifiedAt]   DATETIMEOFFSET(7) NULL,
    [ModifiedBy]   NVARCHAR(100)     NULL,
    [RowVersion]   ROWVERSION        NOT NULL,
    CONSTRAINT [PK_Channel] PRIMARY KEY CLUSTERED ([Id] ASC),
    CONSTRAINT [FK_Channel_Map] FOREIGN KEY ([MapId]) REFERENCES [dbo].[Map] ([Id]) ON DELETE CASCADE
);
GO

CREATE INDEX [IX_Channel_MapId] ON [dbo].[Channel] ([MapId] ASC);
GO
