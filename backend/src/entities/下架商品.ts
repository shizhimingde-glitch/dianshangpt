import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
} from "typeorm";

@Entity("下架商品")
export class 下架商品 {
  @PrimaryGeneratedColumn({ type: "bigint" })
  ID!: number;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  店铺名称!: string;

  @Column({ type: "bigint" })
  商品ID!: number;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  状态!: string;
}
