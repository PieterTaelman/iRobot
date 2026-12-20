CREATE TABLE [dbo].[Map]
(
    [Id]         UNIQUEIDENTIFIER  NOT NULL,
    [RobotId]    UNIQUEIDENTIFIER  NOT NULL,
    [Name]       NVARCHAR(100)     NOT NULL,
    [Version]    INT               NOT NULL CONSTRAINT [DF_Map_Version] DEFAULT (1),
    [DockX]      FLOAT             NOT NULL CONSTRAINT [DF_Map_DockX] DEFAULT (0),
    [DockY]      FLOAT             NOT NULL CONSTRAINT [DF_Map_DockY] DEFAULT (0),
    [CreatedAt]  DATETIMEOFFSET(7) NOT NULL,
    [CreatedBy]  NVARCHAR(100)     NOT NULL,
    [ModifiedAt] DATETIMEOFFSET(7) NULL,
    [ModifiedBy] NVARCHAR(100)     NULL,
    [RowVersion] ROWVERSION        NOT NULL,
    CONSTRAINT [PK_Map] PRIMARY KEY CLUSTERED ([Id] ASC),
    CONSTRAINT [FK_Map_Robot] FOREIGN KEY ([RobotId]) REFERENCES [dbo].[Robot] ([Id]) ON DELETE CASCADE
);
GO

CREATE INDEX [IX_Map_RobotId] ON [dbo].[Map] ([RobotId] ASC);
GO
