CREATE TABLE [dbo].[Schedule]
(
    [Id]              UNIQUEIDENTIFIER  NOT NULL,
    [RobotId]         UNIQUEIDENTIFIER  NOT NULL,
    [Name]            NVARCHAR(100)     NOT NULL,
    [DaysMask]        INT               NOT NULL,
    [TimeOfDay]       TIME(0)           NOT NULL,
    [AreaIdsJson]     NVARCHAR(MAX)     NOT NULL,
    [CleaningMotors]  BIT               NOT NULL CONSTRAINT [DF_Schedule_CleaningMotors] DEFAULT (1),
    [Enabled]         BIT               NOT NULL CONSTRAINT [DF_Schedule_Enabled] DEFAULT (1),
    [LastTriggeredAt] DATETIMEOFFSET(7) NULL,
    [CreatedAt]       DATETIMEOFFSET(7) NOT NULL,
    [CreatedBy]       NVARCHAR(100)     NOT NULL,
    [ModifiedAt]      DATETIMEOFFSET(7) NULL,
    [ModifiedBy]      NVARCHAR(100)     NULL,
    [RowVersion]      ROWVERSION        NOT NULL,
    CONSTRAINT [PK_Schedule] PRIMARY KEY CLUSTERED ([Id] ASC),
    CONSTRAINT [FK_Schedule_Robot] FOREIGN KEY ([RobotId]) REFERENCES [dbo].[Robot] ([Id]) ON DELETE CASCADE
);
GO

CREATE INDEX [IX_Schedule_RobotId] ON [dbo].[Schedule] ([RobotId] ASC);
GO
